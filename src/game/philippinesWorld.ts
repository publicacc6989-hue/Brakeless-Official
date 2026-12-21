import * as THREE from 'three';
import { computeRoadChunkWindowUpdates, type WorldReplaySnapshot } from './replayMath';
import {
  DraftCandidate,
  getPhilippinesElevationY,
  getPhilippinesGradePercent,
  getPhilippinesPitchAngle,
  getPhilippinesRoadCenterX,
  getPhilippinesRoadHalfWidth,
  getPhilippinesTerrainY,
  getPhilippinesYawAngle,
  isOccludedByTerrainCrest,
  PHILIPPINES_LAP_LENGTH,
} from './philippinesMath';
import {
  BuiltNpcCyclist,
  BuiltPhVehicle,
  PhVehicleArchetype,
  PhVehicleAssetBank,
} from './phVehicleBuilder';
import { ProceduralTextures } from './textures';
import {
  applyPhilippinesBarrierShader,
  applyPhilippinesRoadShader,
  applyPhilippinesTerrainShader,
  createPhilippinesPolyHavenTextures,
} from './philippinesTextures';
import { applySmoothShading } from './smoothShading';
import type { EnvironmentAtmosphere } from './environmentMath';
import { createSkidMarkRibbon } from './skidMarks';
import { createSkidSmokePool } from './skidSmoke';
import type { ParticlesQualityLevel } from './types';
import { buildMtbBike } from './mtbBuilder';
import { buildRiderRig, RiderRig } from './riderRig';
import { BuiltTrackBike } from './bikeBuilder';
import {
  ALL_MTB_FRAMESETS,
  BikeConfig,
  DEFAULT_BIKE_CONFIG,
  DEFAULT_FITMENT,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_HANDLEBARS,
  MTB_WHEEL_SIZES,
  MTB_WHEELSETS,
} from './types';
import {
  CRITERIUM_ESCORT_MOTO_COUNT,
  CRITERIUM_MAX_BOTS,
  EscortMotoTarget,
} from './criteriumRaceMath';
import {
  computeMtbCrankDelta,
  getMtbCogTeeth,
  getMtbWheelOuterRadius,
} from './chainMath';
import {
  LODManager,
  LodFrameStats,
  LodManagedObject,
  LodTier,
  type VehicleLodRenderOptions,
} from './lodManager';
import {
  computeBalancedBotStats,
  DEFAULT_PLAYER_STATS,
  PlayerStats,
} from './playerStats';

const CHUNK_LENGTH = 28;
const CHUNK_COUNT = 12;
const ROAD_SEGS_Z = 14;
const TERRAIN_HALF_W = 54;
const TERRAIN_COLS = 16;

export interface PhTrafficVehicle {
  built: BuiltPhVehicle;
  lodEntry?: LodManagedObject;
  z: number;
  laneFrac: number;
  laneOffsetX: number;
  speedMps: number; // >0 = moving forward along -Z, <0 = oncoming (+Z)
  nearMissed: boolean;
  bumpCooldown: number;
  wheelAngle: number;
}

export interface PhNpcCyclist {
  built: BuiltNpcCyclist;
  lodEntry?: LodManagedObject;
  z: number;
  laneFrac?: number;
  laneOffsetX: number;
  baseSpeedMps: number;
  speedMps: number;
  wheelAngle: number;
  crankAngle: number;
  bumpCooldown: number;
}

export interface RaceBotRacer {
  id: string;
  name: string;
  bike: BuiltTrackBike;
  rider: RiderRig;
  group: THREE.Group;
  lod1Pivot: THREE.Group;
  lod1Wheels: THREE.Object3D[];
  lodEntry?: LodManagedObject;
  lodTier: LodTier;
  contactShadow: THREE.Mesh;
  wheelRadius: number;
  chainringTeeth: number;
  cogIndex: number;
  z: number;
  lateralOffset: number;
  speedMps: number;
  baseSkill: number;
  windResistanceStat: number;
  strengthStat: number;
  speedStat: number;
  isAceRival: boolean;
  staminaState: { stamina: number; inCooldown: boolean; final300mBoosted: boolean };
  isSprinting: boolean;
  isBlocking: boolean;
  aeroActive: boolean;
  aeroIntensity: number;
  sprintIntensity: number;
  tuckIntensity: number;
  ragdollTimer: number;
  ragdollSeed: number;
  bumpConsistency: number;
  bumpingCount: number;
  clashCooldown: number;
  wheelAngle: number;
  crankAngle: number;
  steerAngle: number;
  leanAngle: number;
  bikeRockAngle: number;
}

export interface RaceEscortMoto {
  index: number;
  group: THREE.Group;
  lodEntry?: LodManagedObject;
  wheels: THREE.Object3D[];
  strobeMat: THREE.MeshBasicMaterial;
  z: number;
  laneOffsetX: number;
  speedMps: number;
  wheelAngle: number;
  role: 'front' | 'back' | 'breakaway';
  isCameraMoto: boolean;
}

interface PhChunk {
  startZ: number;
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

export interface PhilippinesWorldHandle {
  mapId: 'philippines' | 'philippines-race';
  isRaceMode: boolean;
  root: THREE.Group;
  chunks: [];
  cars: [];
  phVehicles: PhTrafficVehicle[];
  npcCyclists: PhNpcCyclist[];
  raceBots: RaceBotRacer[];
  escortMotos: RaceEscortMoto[];
  getDraftCandidates: () => DraftCandidate[];
  getLodStats: () => LodFrameStats;
  syncCameraOcclusion: (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl?: boolean
  ) => void;
  setRenderOptions?: (
    opts: VehicleLodRenderOptions & {
      isSoftwareGl?: boolean;
      cloudsEnabled?: boolean;
      particlesQuality?: ParticlesQualityLevel;
    }
  ) => void;
  setTrafficEnabled?: (enabled: boolean) => void;
  updateAroundPlayer: (
    playerZ: number,
    dt: number,
    isPlaying: boolean,
    focusX?: number,
    focusZ?: number
  ) => void;
  syncRaceBotsVisuals?: (dt: number, elapsedSec: number, isPlaying: boolean) => void;
  syncRaceBotsStats?: (playerStats: PlayerStats) => void;
  updateEscortMotos?: (
    targets: EscortMotoTarget[],
    dt: number,
    isPlaying: boolean,
    elapsedSec: number
  ) => void;
  setEnvironment?: (env: EnvironmentAtmosphere) => void;
  captureReplaySnapshot?: () => WorldReplaySnapshot | null;
  applyReplaySnapshot?: (snap: WorldReplaySnapshot) => void;
  resetWorld: (startZ: number, startX?: number) => void;
  spawnSkidParticle: (x: number, y: number, z: number, kickVx?: number, kickVz?: number) => void;
  addSkidMarkPoint: (x: number, y: number, z: number) => void;
  endSkidMark: () => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

const _instMat = new THREE.Matrix4();
const _instPos = new THREE.Vector3();
const _instQuat = new THREE.Quaternion();
const _instScale = new THREE.Vector3();
const _instColor = new THREE.Color();
// Pre-allocated culling sphere/center used for chunk/arch bounds (zero GC inside tick)
const _upAxis = new THREE.Vector3(0, 1, 0);

function buildRoadChunkGeometry(): THREE.BufferGeometry {
  const vertsX = 2;
  const vertsZ = ROAD_SEGS_Z + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const uvs = new Float32Array(vertsX * vertsZ * 2);
  const indices: number[] = [];

  for (let iz = 0; iz < vertsZ; iz++) {
    const v = iz / ROAD_SEGS_Z;
    uvs[iz * 4 + 0] = 0;
    uvs[iz * 4 + 1] = v * 2.5;
    uvs[iz * 4 + 2] = 1;
    uvs[iz * 4 + 3] = v * 2.5;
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

function updatePhChunkVertices(chunk: PhChunk, startZ: number): void {
  chunk.startZ = startZ;
  chunk.midZ = startZ - CHUNK_LENGTH * 0.5;
  chunk.midX = getPhilippinesRoadCenterX(chunk.midZ);
  chunk.midY = getPhilippinesElevationY(chunk.midZ);

  const roadPos = chunk.roadGeo.attributes.position as THREE.BufferAttribute;
  const railLPos = chunk.railLGeo.attributes.position as THREE.BufferAttribute;
  const railRPos = chunk.railRGeo.attributes.position as THREE.BufferAttribute;
  const tPos = chunk.terrainGeo.attributes.position as THREE.BufferAttribute;
  const tCol = chunk.terrainGeo.attributes.color as THREE.BufferAttribute;
  const vertsX = TERRAIN_COLS + 1;

  const lowY = 0.36;
  const highY = 0.72;
  const railGap = 0.28;

  for (let iz = 0; iz <= ROAD_SEGS_Z; iz++) {
    const z = startZ - (iz / ROAD_SEGS_Z) * CHUNK_LENGTH;
    const cx = getPhilippinesRoadCenterX(z);
    const cy = getPhilippinesElevationY(z);
    const roadHalfW = getPhilippinesRoadHalfWidth(z);

    // 1. Road ribbon (lifted +0.025m above zero-datum so terrain skirt never bleeds through)
    roadPos.setXYZ(iz * 2 + 0, cx - roadHalfW, cy + 0.025, z);
    roadPos.setXYZ(iz * 2 + 1, cx + roadHalfW, cy + 0.025, z);

    // 2. Concrete/metal guardrail hugging dynamic road edge
    const lx = cx - roadHalfW - railGap;
    const rx = cx + roadHalfW + railGap;
    railLPos.setXYZ(iz * 2 + 0, lx, cy + lowY, z);
    railLPos.setXYZ(iz * 2 + 1, lx, cy + highY, z);
    railRPos.setXYZ(iz * 2 + 0, rx, cy + lowY, z);
    railRPos.setXYZ(iz * 2 + 1, rx, cy + highY, z);

    // 3. Tropical Terrain skirt with explicit vertices anchored at shoulder edges (TERRAIN_COLS = 16)
    const offsets = [
      -TERRAIN_HALF_W,
      -36,
      -24,
      -(roadHalfW + 8.5),
      -(roadHalfW + 4.5),
      -(roadHalfW + 1.9),
      -(roadHalfW + 0.25),
      -roadHalfW * 0.5,
      0,
      roadHalfW * 0.5,
      roadHalfW + 0.25,
      roadHalfW + 1.9,
      roadHalfW + 4.5,
      roadHalfW + 8.5,
      24,
      36,
      TERRAIN_HALF_W,
    ];
    for (let ix = 0; ix <= TERRAIN_COLS; ix++) {
      const offset = offsets[ix];
      const wx = cx + offset;
      const idx = iz * vertsX + ix;
      const wy = getPhilippinesTerrainY(wx, z);
      tPos.setXYZ(idx, wx, wy, z);

      const relY = wy - cy;
      const noise = Math.sin(wx * 0.4 + z * 0.3) * 0.04;
      if (Math.abs(offset) < roadHalfW + 1.95) {
        tCol.setXYZ(idx, 0.27, 0.26, 0.24);
      } else if (relY > 1.4) {
        // Lush tropical mountain cliffs with warm limestone rock
        const moss = Math.min(0.24, relY * 0.014);
        tCol.setXYZ(idx, 0.20 + moss * 0.3 + noise, 0.28 + moss * 0.7 + noise, 0.16 + moss * 0.25);
      } else {
        // Tropical lowland grass & palms
        const shade = Math.max(0.45, 1.0 - Math.abs(relY) * 0.012);
        tCol.setXYZ(idx, (0.14 + noise * 0.5) * shade, (0.35 + noise) * shade, (0.13 + noise * 0.3) * shade);
      }
    }
  }

  roadPos.needsUpdate = true;
  chunk.roadGeo.computeVertexNormals();
  chunk.roadGeo.computeBoundingSphere();

  railLPos.needsUpdate = true;
  railRPos.needsUpdate = true;
  chunk.railLGeo.computeVertexNormals();
  chunk.railRGeo.computeVertexNormals();
  chunk.railLGeo.computeBoundingSphere();
  chunk.railRGeo.computeBoundingSphere();

  tPos.needsUpdate = true;
  tCol.needsUpdate = true;
  chunk.terrainGeo.computeVertexNormals();
  chunk.terrainGeo.computeBoundingSphere();
}

function createCritArchBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  // PH flag colors trim bars
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 114, 512, 14);

  // Checkered sides
  for (let x = 0; x < 72; x += 16) {
    for (let y = 16; y < 112; y += 16) {
      const white = ((x + y) / 16) % 2 === 0;
      ctx.fillStyle = white ? '#f8fafc' : '#1e293b';
      ctx.fillRect(x, y, 16, 16);
      ctx.fillRect(512 - 16 - x, y, 16, 16);
    }
  }

  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PHILIPPINES CRIT', 256, 54);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('6-LANE HIGHWAY · MOUNTAIN · SPRINT', 256, 90);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarangayHouseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Plaster concrete wall base (multiplied by instance tint)
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 256, 256);

  // Darker lower damp-proof skirt
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 196, 256, 60);

  // Corrugated awning / sari-sari stall overhang shadow & striped tarp
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(24, 118, 128, 22);
  ctx.fillStyle = '#facc15';
  for (let x = 28; x < 146; x += 24) {
    ctx.fillRect(x, 118, 10, 22);
  }

  // Storefront counter window & wooden jalousie windows
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(36, 144, 104, 52);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(36, 192, 104, 10);

  // Doorway
  ctx.fillStyle = '#451a03';
  ctx.fillRect(172, 134, 48, 122);

  // Upper floor windows
  ctx.fillStyle = '#334155';
  ctx.fillRect(34, 34, 68, 48);
  ctx.fillRect(154, 34, 68, 48);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(34, 34, 68, 48);
  ctx.strokeRect(154, 34, 68, 48);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildPhilippinesWorld(
  textures: ProceduralTextures,
  quality: 'low' | 'balanced' | 'high',
  isRaceMode = false,
  renderOptions?: VehicleLodRenderOptions & { isSoftwareGl?: boolean }
): PhilippinesWorldHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const lodManager = new LODManager(quality, isOccludedByTerrainCrest, renderOptions);
  const isLowEnd = quality === 'low' || Boolean(renderOptions?.isSoftwareGl);
  const phTex = createPhilippinesPolyHavenTextures(quality);
  disposables.push(phTex);

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.phHighwayRoadMap,
    roughness: 0.82,
    metalness: 0.05,
  });
  applyPhilippinesRoadShader(roadMat, phTex, isLowEnd);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  applyPhilippinesTerrainShader(terrainMat, phTex, isLowEnd);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.68,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  applyPhilippinesBarrierShader(railMat, phTex, isLowEnd);
  disposables.push(roadMat, terrainMat, railMat);

  const chunks: PhChunk[] = [];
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
    const railRMesh = new THREE.Mesh(railRGeo, railMat);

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

  // Criterium Start / Finish Arch spanning the 6-lane highway
  const archGroup = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(0.65, 6.2, 0.65);
  pillarGeo.translate(0, 3.1, 0);
  const bannerGeo = new THREE.BoxGeometry(22.6, 1.55, 0.48);
  const bannerTex = createCritArchBannerTexture();
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.6 });
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.35 });
  disposables.push(pillarGeo, bannerGeo, bannerTex, pillarMat, bannerMat);

  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.x = -11.3;
  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.x = 11.3;
  const archBanner = new THREE.Mesh(bannerGeo, bannerMat);
  archBanner.position.set(0, 5.4, 0);
  archGroup.add(leftPillar, rightPillar, archBanner);
  root.add(archGroup);

  // Instanced Tropical Scenery (Palms, Broadleaf Trees, Street Poles, Sari-Sari Roadside Houses)
  const treeCount = quality === 'low' ? 60 : quality === 'balanced' ? 96 : 128;
  const poleCount = quality === 'low' ? 24 : 36;
  const houseCount = quality === 'low' ? 16 : 24;

  const palmTrunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 6.2, 6);
  palmTrunkGeo.translate(0, 3.1, 0);
  const palmCrownGeo = new THREE.ConeGeometry(2.35, 2.4, 6);
  palmCrownGeo.translate(0, 6.4, 0);
  const broadCanopyGeo = new THREE.DodecahedronGeometry(2.15, 0);
  broadCanopyGeo.translate(0, 3.5, 0);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xc2a891,
    map: phTex.barkDiff,
    ...(phTex.barkNormal !== phTex.flatNormal ? { normalMap: phTex.barkNormal } : {}),
    roughness: 0.92,
  });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 6.8, 6);
  poleGeo.translate(0, 3.4, 0);
  const lampGeo = new THREE.BoxGeometry(0.85, 0.12, 0.25);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

  const houseGeo = new THREE.BoxGeometry(5.6, 3.4, 6.2);
  houseGeo.translate(0, 1.7, 0);
  const roofGeo = new THREE.ConeGeometry(4.5, 1.5, 4);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.translate(0, 4.1, 0);
  const houseTex = createBarangayHouseTexture();
  const houseMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: houseTex,
    roughness: 0.88,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: phTex.ironDiff,
    ...(phTex.ironNormal !== phTex.flatNormal ? { normalMap: phTex.ironNormal } : {}),
    roughness: 0.62,
    metalness: 0.35,
  });

  disposables.push(
    palmTrunkGeo,
    palmCrownGeo,
    broadCanopyGeo,
    trunkMat,
    frondMat,
    poleGeo,
    lampGeo,
    poleMat,
    lampMat,
    houseGeo,
    roofGeo,
    houseTex,
    houseMat,
    roofMat
  );

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, treeCount);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, frondMat, treeCount);
  const broadTrees = new THREE.InstancedMesh(broadCanopyGeo, frondMat, Math.floor(treeCount * 0.6));
  const polesMesh = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const lampsMesh = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);
  const housesMesh = new THREE.InstancedMesh(houseGeo, houseMat, houseCount);
  const roofsMesh = new THREE.InstancedMesh(roofGeo, roofMat, houseCount);

  for (const im of [palmTrunks, palmCrowns, broadTrees, polesMesh, lampsMesh, housesMesh, roofsMesh]) {
    im.frustumCulled = false;
  }
  root.add(palmTrunks, palmCrowns, broadTrees, polesMesh, lampsMesh, housesMesh, roofsMesh);

  const totalSpan = CHUNK_COUNT * CHUNK_LENGTH;
  const treeSlots = Array.from({ length: treeCount }, (_, i) => ({
    side: i % 2 === 0 ? 1 : -1,
    dist: 4.5 + ((i * 37) % 32),
    scale: 0.78 + ((i * 19) % 45) / 100,
    z: -((i / treeCount) * totalSpan),
  }));
  const broadSlots = Array.from({ length: Math.floor(treeCount * 0.6) }, (_, i) => ({
    side: i % 2 === 0 ? -1 : 1,
    dist: 6.2 + ((i * 29) % 28),
    scale: 0.75 + ((i * 23) % 50) / 100,
    z: -((i / (treeCount * 0.6)) * totalSpan) - 4,
  }));
  const poleSlots = Array.from({ length: poleCount }, (_, i) => ({
    side: i % 2 === 0 ? 1 : -1,
    z: -((i / poleCount) * totalSpan),
  }));
  const houseSlots = Array.from({ length: houseCount }, (_, i) => ({
    side: i % 2 === 0 ? 1 : -1,
    dist: 6.0 + ((i * 17) % 8),
    z: -((i / houseCount) * totalSpan) - 8,
  }));

  // Initialize static per-instance colors once (avoids re-uploading instanceColor every frame)
  for (let i = 0; i < treeCount; i++) {
    const g = 0.28 + ((i * 11) % 20) / 100;
    _instColor.setRGB(g * 0.45, g * 1.15, g * 0.35);
    palmCrowns.setColorAt(i, _instColor);
  }
  if (palmCrowns.instanceColor) palmCrowns.instanceColor.needsUpdate = true;

  for (let i = 0; i < broadSlots.length; i++) {
    const g = 0.24 + ((i * 17) % 18) / 100;
    _instColor.setRGB(g * 0.48, g * 1.08, g * 0.42);
    broadTrees.setColorAt(i, _instColor);
  }
  if (broadTrees.instanceColor) broadTrees.instanceColor.needsUpdate = true;

  const houseWallPalettes = [
    [0.82, 0.76, 0.64],
    [0.68, 0.78, 0.86],
    [0.86, 0.72, 0.56],
    [0.74, 0.82, 0.72],
  ] as const;
  const houseRoofPalettes = [
    [0.72, 0.2, 0.18],
    [0.18, 0.38, 0.68],
    [0.16, 0.52, 0.36],
    [0.45, 0.48, 0.52],
  ] as const;
  for (let i = 0; i < houseCount; i++) {
    const hp = houseWallPalettes[i % 4];
    _instColor.setRGB(hp[0], hp[1], hp[2]);
    housesMesh.setColorAt(i, _instColor);

    const rp = houseRoofPalettes[i % 4];
    _instColor.setRGB(rp[0], rp[1], rp[2]);
    roofsMesh.setColorAt(i, _instColor);
  }
  if (housesMesh.instanceColor) housesMesh.instanceColor.needsUpdate = true;
  if (roofsMesh.instanceColor) roofsMesh.instanceColor.needsUpdate = true;

  // Distant Lush Philippine Tropical Mountain Backdrop Ring
  const ridgeGroup = new THREE.Group();
  const peakGeo = new THREE.ConeGeometry(88, 125, 7);
  const peakMat = new THREE.MeshStandardMaterial({
    color: 0x587a66,
    map: phTex.rockDiff,
    ...(phTex.rockNormal !== phTex.flatNormal ? { normalMap: phTex.rockNormal } : {}),
    roughness: 0.92,
  });
  disposables.push(peakGeo, peakMat);

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const radius = 250 + (i % 3) * 45;
    const peak = new THREE.Mesh(peakGeo, peakMat);
    peak.scale.set(1.25 + (i % 3) * 0.25, 0.7 + (i % 4) * 0.24, 1.25);
    peak.position.set(Math.cos(angle) * radius, 8, Math.sin(angle) * radius);
    peak.rotation.y = i * 0.7;
    ridgeGroup.add(peak);
  }
  root.add(ridgeGroup);

  // Build Philippine Vehicle Fleet (Tricycles, Cars, Trucks) using shared AssetBank
  const assetBank = new PhVehicleAssetBank(textures);
  disposables.push(assetBank);

  const phVehicleSpecs: Array<{
    arch: PhVehicleArchetype;
    color: number;
    isForward: boolean;
    laneFrac: number;
    speedMps: number;
    initOffsetZ: number;
  }> = [
    // Forward (-Z, right side lanes) — prime drafting targets visible from spawn!
    { arch: 'ph-tricycle', color: 0x60a5fa, isForward: true, laneFrac: 0.56, speedMps: 8.8, initOffsetZ: -17 },
    { arch: 'ph-jeepney', color: 0xdc2626, isForward: true, laneFrac: 0.42, speedMps: 11.4, initOffsetZ: -34 },
    { arch: 'ph-taxi', color: 0xf8fafc, isForward: true, laneFrac: 0.24, speedMps: 14.2, initOffsetZ: -52 },
    { arch: 'ph-elf-truck', color: 0x1d4ed8, isForward: true, laneFrac: 0.46, speedMps: 11.6, initOffsetZ: -74 },
    { arch: 'ph-tricycle', color: 0x3b82f6, isForward: true, laneFrac: 0.64, speedMps: 9.2, initOffsetZ: -96 },
    { arch: 'ph-uv-van', color: 0xf1f5f9, isForward: true, laneFrac: 0.22, speedMps: 15.2, initOffsetZ: -118 },
    { arch: 'ph-wing-van', color: 0xe2e8f0, isForward: true, laneFrac: 0.40, speedMps: 12.8, initOffsetZ: -144 },
    { arch: 'ph-suv', color: 0x334155, isForward: true, laneFrac: 0.20, speedMps: 16.0, initOffsetZ: -172 },
    { arch: 'ph-sedan', color: 0xdc2626, isForward: true, laneFrac: 0.44, speedMps: 14.0, initOffsetZ: -198 },
    { arch: 'ph-tricycle', color: 0x10b981, isForward: true, laneFrac: 0.64, speedMps: 9.6, initOffsetZ: -224 },
    // Oncoming (+Z, left side lanes)
    { arch: 'ph-jeepney', color: 0x2563eb, isForward: false, laneFrac: -0.44, speedMps: -11.5, initOffsetZ: -44 },
    { arch: 'ph-taxi', color: 0xf8fafc, isForward: false, laneFrac: -0.22, speedMps: -13.5, initOffsetZ: -90 },
    { arch: 'ph-tricycle', color: 0x60a5fa, isForward: false, laneFrac: -0.64, speedMps: -9.0, initOffsetZ: -138 },
    { arch: 'ph-wing-van', color: 0xe2e8f0, isForward: false, laneFrac: -0.46, speedMps: -12.6, initOffsetZ: -186 },
    { arch: 'ph-sedan', color: 0x475569, isForward: false, laneFrac: -0.24, speedMps: -14.2, initOffsetZ: -236 },
  ];

  // Race Mode: oncoming traffic ONLY (no cars driving through the right side!).
  // Free Roam: both forward drafting targets (right lanes) and oncoming traffic (left lanes).
  const activeSpecs = isRaceMode
    ? phVehicleSpecs.filter((spec) => !spec.isForward)
    : phVehicleSpecs;

  const phVehicles: PhTrafficVehicle[] = activeSpecs.map((spec) => {
    let built: BuiltPhVehicle;
    if (spec.arch === 'ph-tricycle') {
      built = assetBank.buildTricycle(spec.color);
    } else if (
      spec.arch === 'ph-jeepney' ||
      spec.arch === 'ph-elf-truck' ||
      spec.arch === 'ph-wing-van'
    ) {
      built = assetBank.buildTruck(spec.arch);
    } else {
      built = assetBank.buildCar(spec.arch, spec.color);
    }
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
    const startZ = spec.initOffsetZ;
    const roadHalfW = getPhilippinesRoadHalfWidth(startZ);
    return {
      built,
      lodEntry,
      z: startZ,
      laneFrac: spec.laneFrac,
      laneOffsetX: spec.laneFrac * roadHalfW,
      speedMps: spec.speedMps,
      nearMissed: false,
      bumpCooldown: 0,
      wheelAngle: 0,
    };
  });

  // Race Mode: Parked roadside cars + 6 Escort Motos + 10 Full-Detail MTB Bots (no crowds)
  const parkedVehicles: Array<{ built: BuiltPhVehicle; z: number; side: number }> = [];
  if (isRaceMode) {
    const parkedPlacements: Array<{ z: number; side: number; arch: PhVehicleArchetype; color: number }> = [
      { z: -22, side: -1, arch: 'ph-suv', color: 0x334155 },
      { z: -48, side: 1, arch: 'ph-sedan', color: 0xdc2626 },
      { z: -86, side: -1, arch: 'ph-uv-van', color: 0xf1f5f9 },
      { z: -135, side: 1, arch: 'ph-tricycle', color: 0x60a5fa },
      { z: -260, side: -1, arch: 'ph-taxi', color: 0xf8fafc },
      { z: -420, side: 1, arch: 'ph-jeepney', color: 0x2563eb },
      { z: -610, side: -1, arch: 'ph-sedan', color: 0x475569 },
      { z: -3020, side: 1, arch: 'ph-suv', color: 0x1e293b },
      { z: -3240, side: -1, arch: 'ph-uv-van', color: 0xe2e8f0 },
      { z: -3480, side: 1, arch: 'ph-tricycle', color: 0x3b82f6 },
      { z: -3558, side: -1, arch: 'ph-taxi', color: 0xf8fafc },
      { z: -3592, side: 1, arch: 'ph-sedan', color: 0xdc2626 },
    ];
    for (const p of parkedPlacements) {
      const built =
        p.arch === 'ph-tricycle'
          ? assetBank.buildTricycle(p.color)
          : p.arch === 'ph-jeepney' || p.arch === 'ph-elf-truck' || p.arch === 'ph-wing-van'
          ? assetBank.buildTruck(p.arch)
          : assetBank.buildCar(p.arch, p.color);
      const cx = getPhilippinesRoadCenterX(p.z);
      const cy = getPhilippinesElevationY(p.z);
      const hw = getPhilippinesRoadHalfWidth(p.z);
      const yaw = getPhilippinesYawAngle(p.z);
      built.group.position.set(cx + p.side * (hw + 1.85), cy - 0.05, p.z);
      built.group.rotation.set(getPhilippinesPitchAngle(p.z), yaw + (p.side < 0 ? Math.PI : 0), 0, 'YXZ');
      root.add(built.group);
      lodManager.register({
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
      parkedVehicles.push({ built, z: p.z, side: p.side });
    }
  }

  // 6 Race Escort Motorcycles (3 front, 3 back; #0 carries camera operator for breakaway chase)
  const escortMotos: RaceEscortMoto[] = isRaceMode
    ? Array.from({ length: CRITERIUM_ESCORT_MOTO_COUNT }, (_, idx) => {
        const built = assetBank.buildRaceMotorcycle(idx === 0);
        built.group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = false;
          }
        });
        root.add(built.group);
        const lodEntry = lodManager.register({
          category: 'moto',
          root: built.group,
          lod0: built.lod0,
          lod1: built.lod1,
          lod2: built.lod2,
          shadow: built.shadow,
          boundingRadius: 2.0,
          centerOffsetY: 0.9,
          occlusionHeight: 1.8,
        });
        return {
          index: idx,
          group: built.group,
          lodEntry,
          wheels: built.wheels,
          strobeMat: built.strobeMat,
          z: -2,
          laneOffsetX: 0,
          speedMps: 0,
          wheelAngle: 0,
          role: idx < 3 ? 'front' : 'back',
          isCameraMoto: idx === 0,
        };
      })
    : [];

  // 10 Full-Detail MTB Racer Bots (LOD0 full detail near player, LOD1 5-mesh proxy mid-range, LOD2 1-mesh silhouette far)
  const botShadowGeo = new THREE.PlaneGeometry(0.85, 1.75);
  botShadowGeo.rotateX(-Math.PI / 2);
  const botShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.48,
  });
  const botLodUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const botLodWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.045, 10);
  botLodWheelGeo.rotateZ(Math.PI / 2);
  const botLodHeadGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const botLodTireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const botLodHelmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });
  disposables.push(
    botShadowGeo,
    botShadowMat,
    botLodUnitBoxGeo,
    botLodWheelGeo,
    botLodHeadGeo,
    botLodTireMat,
    botLodHelmetMat
  );

  const botAccentPalette = [
    '#3b82f6', '#10b981', '#f97316', '#ec4899', '#eab308',
    '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16', '#f43f5e',
  ];
  const botFramePalette = [
    '#1e293b', '#dc2626', '#0f766e', '#f5f5f4', '#2563eb',
    '#d97706', '#334155', '#059669', '#be123c', '#4f46e5',
  ];
  const botNames = [
    'Cruz', 'Santos', 'Reyes', 'Bautista', 'Ocampo',
    'Mendoza', 'Dela Rosa', 'Villanueva', 'Torres', 'Ramos',
  ];

  const raceBots: RaceBotRacer[] = isRaceMode
    ? Array.from({ length: CRITERIUM_MAX_BOTS }, (_, idx) => {
        const mtbFrameset = ALL_MTB_FRAMESETS[idx % ALL_MTB_FRAMESETS.length].id;
        const mtbFork = MTB_FORKS[idx % MTB_FORKS.length].id;
        const mtbCrankset = MTB_CRANKSETS[idx % MTB_CRANKSETS.length].id;
        const mtbHandlebar = MTB_HANDLEBARS[idx % MTB_HANDLEBARS.length].id;
        const mtbWheelSize = MTB_WHEEL_SIZES[(idx + 1) % MTB_WHEEL_SIZES.length].id;
        const mtbWheelset = MTB_WHEELSETS[idx % MTB_WHEELSETS.length].id;
        const chainringTeeth = [36, 38, 40, 42][idx % 4];

        const botConfig: BikeConfig = {
          ...DEFAULT_BIKE_CONFIG,
          category: 'mtb',
          mtbFrameset,
          mtbFork,
          mtbCrankset,
          mtbHandlebar,
          mtbWheelSize,
          mtbWheelset,
          mtbChainringTeeth: chainringTeeth,
          mtbCustomPaint: true,
          frameColor: botFramePalette[idx % botFramePalette.length],
          accentColor: botAccentPalette[idx % botAccentPalette.length],
          rearTailLight: false,
          fitment: { ...DEFAULT_FITMENT },
        };

        const bike = buildMtbBike(botConfig, textures, { detailLevel: 'racer' });
        bike.framePivot.rotation.order = 'YXZ';
        const rider = buildRiderRig(botConfig.accentColor);
        bike.framePivot.add(rider.root);

        const group = new THREE.Group();
        const contactShadow = new THREE.Mesh(botShadowGeo, botShadowMat);
        contactShadow.position.y = 0.02;

        // Build LOD1 (5-mesh articulated lean proxy) & LOD2 (1-mesh silhouette impostor)
        const lod1 = new THREE.Group();
        lod1.visible = false;
        const lod1Pivot = new THREE.Group();
        lod1Pivot.rotation.order = 'YXZ';
        lod1.add(lod1Pivot);

        const lodFrameMat = new THREE.MeshStandardMaterial({
          color: botConfig.frameColor,
          roughness: 0.35,
          metalness: 0.5,
        });
        const lodJerseyMat = new THREE.MeshStandardMaterial({
          color: botConfig.accentColor,
          roughness: 0.72,
        });
        disposables.push(lodFrameMat, lodJerseyMat);

        const wheelR = getMtbWheelOuterRadius(mtbWheelSize);
        const wScale = wheelR / 0.34;
        const lod1FW = new THREE.Mesh(botLodWheelGeo, botLodTireMat);
        lod1FW.scale.set(1, wScale, wScale);
        lod1FW.position.set(0, wheelR, -0.58);
        const lod1RW = new THREE.Mesh(botLodWheelGeo, botLodTireMat);
        lod1RW.scale.set(1, wScale, wScale);
        lod1RW.position.set(0, wheelR, 0.52);

        const lod1Frame = new THREE.Mesh(botLodUnitBoxGeo, lodFrameMat);
        lod1Frame.scale.set(0.08, 0.42, 1.15);
        lod1Frame.position.set(0, 0.56, -0.05);
        const lod1Torso = new THREE.Mesh(botLodUnitBoxGeo, lodJerseyMat);
        lod1Torso.scale.set(0.32, 0.56, 0.38);
        lod1Torso.position.set(0, 1.15, 0.04);
        lod1Torso.rotation.x = 0.68;
        const lod1Head = new THREE.Mesh(botLodHeadGeo, botLodHelmetMat);
        lod1Head.position.set(0, 1.44, -0.2);
        lod1Pivot.add(lod1FW, lod1RW, lod1Frame, lod1Torso, lod1Head);

        const lod2 = new THREE.Mesh(botLodUnitBoxGeo, lodJerseyMat);
        lod2.scale.set(0.38, 1.32, 1.42);
        lod2.position.set(0, 0.76, -0.04);
        lod2.visible = false;

        group.add(contactShadow, bike.root, lod1, lod2);

        // Disable shadow-map casting on bots while keeping crisp contact shadows for 60 FPS performance
        group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = false;
          }
        });
        root.add(group);
        disposables.push(bike, rider);

        // 2x5 starting peloton grid across right highway lanes
        const row = Math.floor(idx / 2);
        const col = idx % 2;
        const startZ = -1.2 - row * 2.15;
        const startLat = 2.6 + col * 2.4 + (row % 2) * 0.7;

        const botObj: RaceBotRacer = {
          id: `bot-${idx}`,
          name: botNames[idx % botNames.length],
          bike,
          rider,
          group,
          lod1Pivot,
          lod1Wheels: [lod1FW, lod1RW],
          lodTier: 0,
          contactShadow,
          wheelRadius: wheelR,
          chainringTeeth,
          cogIndex: 4,
          z: startZ,
          lateralOffset: startLat,
          speedMps: 0,
          baseSkill: 0.95 + (idx % 5) * 0.025,
          windResistanceStat: 0,
          strengthStat: 0,
          speedStat: 0,
          isAceRival: false,
          staminaState: { stamina: 100, inCooldown: false, final300mBoosted: false },
          isSprinting: false,
          isBlocking: false,
          aeroActive: false,
          aeroIntensity: 0,
          sprintIntensity: 0,
          tuckIntensity: 0,
          ragdollTimer: 0,
          ragdollSeed: (idx + 1) * 1.73,
          bumpConsistency: 0,
          bumpingCount: 0,
          clashCooldown: 0,
          wheelAngle: 0,
          crankAngle: idx * 0.65,
          steerAngle: 0,
          leanAngle: 0,
          bikeRockAngle: 0,
        };

        botObj.lodEntry = lodManager.register({
          category: 'racer',
          root: group,
          lod0: bike.root,
          lod1,
          lod2,
          shadow: contactShadow,
          boundingRadius: 1.85,
          centerOffsetY: 0.85,
          occlusionHeight: 1.75,
          onTierChange: (tier) => {
            botObj.lodTier = tier;
          },
        });

        return botObj;
      })
    : [];

  // Build NPC Cyclists (Free Roam only: 10 MTBs + 4 Fixies)
  const npcFramePalette = [
    0xef4444, 0x22c55e, 0x3b82f6, 0xf59e0b, 0x14b8a6, 0xeab308, 0xec4899,
    0xf8fafc, 0x6366f1, 0xf97316, 0x84cc16, 0x06b6d4, 0xa855f7, 0xe11d48,
  ];
  const npcJerseyPalette = [
    0x1e293b, 0xdc2626, 0x0284c7, 0x16a34a, 0xd97706, 0x7c3aed, 0x0f766e,
    0xbe123c, 0x334155, 0x2563eb, 0xca8a04, 0x059669, 0x4f46e5, 0x9f1239,
  ];

  const npcCyclists: PhNpcCyclist[] = isRaceMode
    ? []
    : Array.from({ length: 14 }, (_, idx) => {
        const kind: 'mtb' | 'fixie' = idx < 10 ? 'mtb' : 'fixie';
        const built = assetBank.buildNpcCyclist(
          kind,
          npcFramePalette[idx % npcFramePalette.length],
          npcJerseyPalette[idx % npcJerseyPalette.length]
        );
        root.add(built.group);
        const lodEntry = lodManager.register({
          category: 'npc',
          root: built.group,
          lod0: built.lod0,
          lod1: built.lod1,
          lod2: built.lod2,
          boundingRadius: 1.8,
          centerOffsetY: 0.85,
          occlusionHeight: 1.65,
        });
        const startZ = -9 - idx * 14;
        const laneFrac = 0.68 + (idx % 3) * 0.07;
        return {
          built,
          lodEntry,
          z: startZ,
          laneFrac,
          laneOffsetX: laneFrac * getPhilippinesRoadHalfWidth(startZ),
          baseSpeedMps: kind === 'mtb' ? 9.4 + (idx % 4) * 1.1 : 11.0 + (idx % 3) * 1.2,
          speedMps: 10.2,
          wheelAngle: 0,
          crankAngle: idx * 0.7,
          bumpCooldown: 0,
        };
      });

  // Pooled Skid Particles
  const MAX_PARTICLES = 96;
  const skidSmoke = createSkidSmokePool({
    maxParticles: quality === 'low' ? 96 : 192,
    quality: quality === 'low' ? 'medium' : 'high',
  });
  disposables.push(skidSmoke);
  root.add(skidSmoke.mesh);

  const spawnSkidParticle = (x: number, y: number, z: number, kickVx = 0, kickVz = 0) => {
    skidSmoke.spawn(x, y, z, kickVx, kickVz);
  };

  const updateParticles = (dt: number) => {
    skidSmoke.update(dt);
  };

  // Continuous world-anchored Tire Skid Ribbon for Philippines Highway & Mountains
  const skidRibbon = createSkidMarkRibbon(disposables);
  root.add(skidRibbon.mesh);
  const clearSkidMarks = () => skidRibbon.clear();
  const addSkidMarkPoint = (x: number, y: number, z: number) => skidRibbon.addPoint(x, y, z);
  const endSkidMark = () => skidRibbon.endStroke();

  let lastCamZ = 0;
  let lastCamY = 2.0;
  let lastSceneryCamZ = 0;
  let lastSceneryCamY = 2.0;
  let lastPlayerZ = 0;
  let lastAnchorZ = 0;
  let lastScenerySyncZ = 1e9;
  const chunkStartZs = new Array<number>(CHUNK_COUNT).fill(0);

  const syncSceneryAround = (playerZ: number, force = false) => {
    if (!force && Math.abs(playerZ - lastScenerySyncZ) < 1.5) return;
    lastScenerySyncZ = playerZ;
    lastSceneryCamZ = lastCamZ;
    lastSceneryCamY = lastCamY;

    ridgeGroup.position.set(
      getPhilippinesRoadCenterX(playerZ),
      getPhilippinesElevationY(playerZ) - 18,
      playerZ - 35
    );

    // Position Start / Finish Arch 18m ahead of lap boundary (z = -18, -3618, ...)
    const lapIdx = Math.round(Math.max(0, -playerZ - 18) / PHILIPPINES_LAP_LENGTH);
    const archZ = -lapIdx * PHILIPPINES_LAP_LENGTH - 18;
    archGroup.position.set(getPhilippinesRoadCenterX(archZ), getPhilippinesElevationY(archZ), archZ);
    archGroup.rotation.y = getPhilippinesYawAngle(archZ);

    // Palms
    for (let i = 0; i < treeCount; i++) {
      const slot = treeSlots[i];
      while (slot.z > playerZ + 38) slot.z -= totalSpan;
      while (slot.z < playerZ - totalSpan + 38) slot.z += totalSpan;

      if (isOccludedByTerrainCrest(lastCamZ, lastCamY, slot.z, getPhilippinesElevationY(slot.z) + 7)) {
        _instScale.set(0, 0, 0);
        _instPos.set(0, -900, slot.z);
        _instQuat.identity();
        _instMat.compose(_instPos, _instQuat, _instScale);
        palmTrunks.setMatrixAt(i, _instMat);
        palmCrowns.setMatrixAt(i, _instMat);
        continue;
      }

      const roadHalfW = getPhilippinesRoadHalfWidth(slot.z);
      const wx = getPhilippinesRoadCenterX(slot.z) + slot.side * (roadHalfW + slot.dist);
      const wy = getPhilippinesTerrainY(wx, slot.z) - 0.25;
      _instPos.set(wx, wy, slot.z);
      _instQuat.setFromAxisAngle(_upAxis, (i * 1.7) % (Math.PI * 2));
      _instScale.setScalar(slot.scale);
      _instMat.compose(_instPos, _instQuat, _instScale);
      palmTrunks.setMatrixAt(i, _instMat);
      palmCrowns.setMatrixAt(i, _instMat);
    }
    palmTrunks.instanceMatrix.needsUpdate = true;
    palmCrowns.instanceMatrix.needsUpdate = true;

    // Broadleaf tropical trees
    for (let i = 0; i < broadSlots.length; i++) {
      const slot = broadSlots[i];
      while (slot.z > playerZ + 38) slot.z -= totalSpan;
      while (slot.z < playerZ - totalSpan + 38) slot.z += totalSpan;

      if (isOccludedByTerrainCrest(lastCamZ, lastCamY, slot.z, getPhilippinesElevationY(slot.z) + 5)) {
        _instScale.set(0, 0, 0);
        _instPos.set(0, -900, slot.z);
        _instQuat.identity();
        _instMat.compose(_instPos, _instQuat, _instScale);
        broadTrees.setMatrixAt(i, _instMat);
        continue;
      }

      const roadHalfW = getPhilippinesRoadHalfWidth(slot.z);
      const wx = getPhilippinesRoadCenterX(slot.z) + slot.side * (roadHalfW + slot.dist);
      const wy = getPhilippinesTerrainY(wx, slot.z) - 0.35;
      _instPos.set(wx, wy, slot.z);
      _instQuat.setFromAxisAngle(_upAxis, (i * 2.3) % (Math.PI * 2));
      _instScale.setScalar(slot.scale);
      _instMat.compose(_instPos, _instQuat, _instScale);
      broadTrees.setMatrixAt(i, _instMat);
    }
    broadTrees.instanceMatrix.needsUpdate = true;

    // Utility poles & warm streetlights hugging road edge
    for (let i = 0; i < poleCount; i++) {
      const slot = poleSlots[i];
      while (slot.z > playerZ + 36) slot.z -= totalSpan;
      while (slot.z < playerZ - totalSpan + 36) slot.z += totalSpan;

      const roadHalfW = getPhilippinesRoadHalfWidth(slot.z);
      const cx = getPhilippinesRoadCenterX(slot.z);
      const cy = getPhilippinesElevationY(slot.z);
      const px = cx + slot.side * (roadHalfW + 0.85);
      _instPos.set(px, cy, slot.z);
      _instQuat.identity();
      _instScale.set(1, 1, 1);
      _instMat.compose(_instPos, _instQuat, _instScale);
      polesMesh.setMatrixAt(i, _instMat);

      _instPos.set(px - slot.side * 0.48, cy + 6.55, slot.z);
      _instMat.compose(_instPos, _instQuat, _instScale);
      lampsMesh.setMatrixAt(i, _instMat);
    }
    polesMesh.instanceMatrix.needsUpdate = true;
    lampsMesh.instanceMatrix.needsUpdate = true;

    // Roadside Philippine sari-sari / barangay buildings (primarily along flat highway & sprint zones)
    for (let i = 0; i < houseCount; i++) {
      const slot = houseSlots[i];
      while (slot.z > playerZ + 38) slot.z -= totalSpan;
      while (slot.z < playerZ - totalSpan + 38) slot.z += totalSpan;

      const roadHalfW = getPhilippinesRoadHalfWidth(slot.z);
      const isFlatZone = roadHalfW > 9.3;
      if (!isFlatZone || isOccludedByTerrainCrest(lastCamZ, lastCamY, slot.z, getPhilippinesElevationY(slot.z) + 5)) {
        _instScale.set(0, 0, 0);
        _instPos.set(0, -900, slot.z);
        _instQuat.identity();
        _instMat.compose(_instPos, _instQuat, _instScale);
        housesMesh.setMatrixAt(i, _instMat);
        roofsMesh.setMatrixAt(i, _instMat);
        continue;
      }

      const wx = getPhilippinesRoadCenterX(slot.z) + slot.side * (roadHalfW + slot.dist);
      const wy = getPhilippinesTerrainY(wx, slot.z);
      _instPos.set(wx, wy, slot.z);
      _instQuat.identity();
      _instScale.set(1, 0.9 + (i % 3) * 0.16, 1);
      _instMat.compose(_instPos, _instQuat, _instScale);
      housesMesh.setMatrixAt(i, _instMat);
      roofsMesh.setMatrixAt(i, _instMat);
    }
    housesMesh.instanceMatrix.needsUpdate = true;
    roofsMesh.instanceMatrix.needsUpdate = true;
  };

  const positionVehicle = (v: PhTrafficVehicle) => {
    const roadX = getPhilippinesRoadCenterX(v.z);
    const roadY = getPhilippinesElevationY(v.z);
    const yaw = getPhilippinesYawAngle(v.z);
    const pitch = getPhilippinesPitchAngle(v.z);
    const roadHalfW = getPhilippinesRoadHalfWidth(v.z);
    v.laneOffsetX = v.laneFrac * roadHalfW;
    const isOncoming = v.speedMps < 0;

    v.built.group.position.set(roadX + v.laneOffsetX, roadY, v.z);
    v.built.group.rotation.set(
      isOncoming ? -pitch : pitch,
      yaw + (isOncoming ? Math.PI : 0),
      0,
      'YXZ'
    );
  };

  const positionNpc = (npc: PhNpcCyclist) => {
    const roadX = getPhilippinesRoadCenterX(npc.z);
    const roadY = getPhilippinesElevationY(npc.z);
    const yaw = getPhilippinesYawAngle(npc.z);
    const pitch = getPhilippinesPitchAngle(npc.z);
    const roadHalfW = getPhilippinesRoadHalfWidth(npc.z);
    npc.laneOffsetX = (npc.laneFrac ?? 0) * roadHalfW;

    npc.built.group.position.set(roadX + npc.laneOffsetX, roadY, npc.z);
    npc.built.group.rotation.set(pitch, yaw, 0, 'YXZ');
  };

  const syncRaceBotsVisuals = (dt: number, elapsedSec: number, isPlaying: boolean) => {
    for (let i = 0; i < raceBots.length; i++) {
      const bot = raceBots[i];
      const cx = getPhilippinesRoadCenterX(bot.z);
      const cy = getPhilippinesElevationY(bot.z);
      const yaw = getPhilippinesYawAngle(bot.z);
      const pitch = getPhilippinesPitchAngle(bot.z);

      bot.group.position.set(cx + bot.lateralOffset, cy, bot.z);
      bot.group.rotation.set(pitch, yaw, 0, 'YXZ');

      const ds = isPlaying && bot.ragdollTimer <= 0 ? bot.speedMps * dt : 0;
      const wDelta = ds / bot.wheelRadius;
      bot.wheelAngle += wDelta;
      const cogTeeth = getMtbCogTeeth(bot.cogIndex);
      const crankDelta = computeMtbCrankDelta(wDelta, bot.chainringTeeth, cogTeeth, bot.speedMps > 0.5 && bot.ragdollTimer <= 0);
      bot.crankAngle += crankDelta;

      bot.sprintIntensity = THREE.MathUtils.damp(bot.sprintIntensity, bot.isSprinting ? 1 : 0, 8, dt);
      bot.aeroIntensity = THREE.MathUtils.damp(bot.aeroIntensity, bot.aeroActive ? 1 : 0, 8, dt);
      bot.tuckIntensity = THREE.MathUtils.damp(bot.tuckIntensity, bot.speedMps > 4 && !bot.isSprinting ? 1 : 0, 7, dt);

      if (!bot.group.visible || bot.lodTier >= 2) continue;

      const ragdollAmt = bot.ragdollTimer > 0 ? 1 : 0;
      const rock = ragdollAmt > 0 ? 0 : Math.sin(elapsedSec * 7.5 + i) * 0.065 * bot.sprintIntensity;

      if (bot.lodTier === 1) {
        // LOD1: fast mid-range pose without IK or chain-link updates
        if (ragdollAmt > 0) {
          bot.lod1Pivot.rotation.set(0, 0.35 * Math.sin(bot.ragdollSeed), 1.44, 'YXZ');
        } else {
          bot.lod1Pivot.rotation.set(0, 0, -(bot.leanAngle + rock), 'YXZ');
        }
        bot.lod1Wheels[0].rotation.x = -bot.wheelAngle;
        bot.lod1Wheels[1].rotation.x = -bot.wheelAngle;
        continue;
      }

      if (ragdollAmt > 0) {
        bot.bike.framePivot.rotation.set(0, 0.35 * Math.sin(bot.ragdollSeed), 1.44, 'YXZ');
      } else {
        bot.bike.framePivot.rotation.set(0, 0, -(bot.leanAngle + rock), 'YXZ');
      }

      const skipChainLinks = Math.abs(bot.z - lastPlayerZ) > 16;
      bot.bike.updateDrivetrain(
        bot.wheelAngle,
        bot.wheelAngle,
        bot.crankAngle,
        bot.steerAngle,
        elapsedSec,
        bot.cogIndex,
        bot.cogIndex,
        skipChainLinks,
        {
          isPedaling: bot.speedMps > 0.5 && bot.ragdollTimer <= 0,
          isStationary: bot.speedMps <= 0.25,
          speedMps: bot.speedMps,
          crankDelta,
          dt,
        }
      );
      bot.rider.updatePose({
        leftPedal: bot.bike.leftPedalLocalPos,
        rightPedal: bot.bike.rightPedalLocalPos,
        leftGrip: bot.bike.leftGripLocalPos,
        rightGrip: bot.bike.rightGripLocalPos,
        saddlePos: bot.bike.saddleTopLocalPos,
        tuckAmount: bot.tuckIntensity,
        sprintAmount: bot.sprintIntensity,
        skidAmount: 0,
        brakeAmount: 0,
        aeroAmount: bot.aeroIntensity,
        ragdollAmount: ragdollAmt,
        ragdollSeed: bot.ragdollSeed,
        isMtb: true,
        leanAngle: bot.leanAngle,
        bikeRockAngle: bot.bikeRockAngle,
      });
    }
  };

  const updateEscortMotos = (
    targets: EscortMotoTarget[],
    dt: number,
    isPlaying: boolean,
    elapsedSec: number
  ) => {
    for (let i = 0; i < escortMotos.length; i++) {
      const moto = escortMotos[i];
      const tgt = targets[i];
      if (!tgt) continue;
      moto.role = tgt.role;
      const blendZ = 1 - Math.exp(-(tgt.role === 'breakaway' ? 3.8 : 2.6) * dt);
      const blendX = 1 - Math.exp(-3.2 * dt);
      const prevZ = moto.z;
      moto.z += (tgt.targetZ - moto.z) * blendZ;
      moto.laneOffsetX += (tgt.targetLaneX - moto.laneOffsetX) * blendX;
      moto.speedMps = isPlaying ? Math.max(0, (prevZ - moto.z) / Math.max(1e-4, dt)) : 0;

      if (isPlaying) {
        moto.wheelAngle += (Math.max(1.5, moto.speedMps) * dt) / 0.28;
        if (!moto.lodEntry || moto.lodEntry.currentTier === 0) {
          for (const w of moto.wheels) {
            w.rotation.x = -moto.wheelAngle;
          }
        }
      }

      // Flash marshal / camera strobe beacons
      const flash = Math.sin(elapsedSec * 12 + i * 1.4) > 0;
      moto.strobeMat.color.setHex(
        moto.isCameraMoto ? (flash ? 0x38bdf8 : 0x0284c7) : flash ? 0xfbbf24 : 0xd97706
      );

      const cx = getPhilippinesRoadCenterX(moto.z);
      const cy = getPhilippinesElevationY(moto.z);
      const yaw = getPhilippinesYawAngle(moto.z);
      const pitch = getPhilippinesPitchAngle(moto.z);
      moto.group.position.set(cx + moto.laneOffsetX, cy, moto.z);
      moto.group.rotation.set(pitch, yaw, 0, 'YXZ');
    }
  };

  const resetWorld = (startZ: number) => {
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunkStartZ = startZ + CHUNK_LENGTH - i * CHUNK_LENGTH;
      updatePhChunkVertices(chunks[i], chunkStartZ);
    }
    for (let i = 0; i < treeCount; i++) {
      treeSlots[i].z = startZ + 24 - (i / treeCount) * totalSpan;
    }
    for (let i = 0; i < broadSlots.length; i++) {
      broadSlots[i].z = startZ + 20 - (i / broadSlots.length) * totalSpan;
    }
    for (let i = 0; i < poleCount; i++) {
      poleSlots[i].z = startZ + 20 - (i / poleCount) * totalSpan;
    }
    for (let i = 0; i < houseCount; i++) {
      houseSlots[i].z = startZ + 18 - (i / houseCount) * totalSpan;
    }
    lastPlayerZ = startZ;
    lastAnchorZ = startZ;
    syncSceneryAround(startZ, true);

    for (let i = 0; i < phVehicles.length; i++) {
      const v = phVehicles[i];
      v.z = startZ + activeSpecs[i].initOffsetZ;
      v.nearMissed = false;
      v.bumpCooldown = 0;
      positionVehicle(v);
    }

    for (let i = 0; i < npcCyclists.length; i++) {
      const npc = npcCyclists[i];
      npc.z = startZ - 9 - i * 14;
      npc.bumpCooldown = 0;
      lodManager.setEntryHidden(npc.lodEntry, !trafficEnabled);
      npc.built.group.visible = trafficEnabled;
      positionNpc(npc);
    }

    for (let i = 0; i < raceBots.length; i++) {
      const bot = raceBots[i];
      const row = Math.floor(i / 2);
      const col = i % 2;
      bot.z = startZ - 1.2 - row * 2.15;
      bot.lateralOffset = 2.6 + col * 2.4 + (row % 2) * 0.7;
      bot.speedMps = 0;
      bot.cogIndex = 4;
      bot.staminaState = { stamina: 100, inCooldown: false, final300mBoosted: false };
      bot.isSprinting = false;
      bot.isBlocking = false;
      bot.aeroActive = false;
      bot.aeroIntensity = 0;
      bot.sprintIntensity = 0;
      bot.tuckIntensity = 0;
      bot.ragdollTimer = 0;
      bot.bumpConsistency = 0;
      bot.bumpingCount = 0;
      bot.clashCooldown = 0;
      bot.wheelAngle = 0;
      bot.steerAngle = 0;
      bot.leanAngle = 0;
      bot.bikeRockAngle = 0;
    }
    if (isRaceMode) {
      syncRaceBotsVisuals(0.016, 0, false);
      const halfW = getPhilippinesRoadHalfWidth(startZ);
      const initSlots: Array<[number, number]> = [
        [-2.0, -(halfW - 1.5)],
        [-5.5, halfW - 1.5],
        [-9.0, -(halfW - 1.9)],
        [1.5, halfW - 1.8],
        [-0.5, -(halfW - 2.3)],
        [3.5, halfW - 2.3],
      ];
      for (let i = 0; i < escortMotos.length; i++) {
        const moto = escortMotos[i];
        moto.z = startZ + initSlots[i][0];
        moto.laneOffsetX = initSlots[i][1];
        moto.speedMps = 0;
        const cx = getPhilippinesRoadCenterX(moto.z);
        const cy = getPhilippinesElevationY(moto.z);
        moto.group.position.set(cx + moto.laneOffsetX, cy, moto.z);
        moto.group.rotation.set(getPhilippinesPitchAngle(moto.z), getPhilippinesYawAngle(moto.z), 0, 'YXZ');
      }
    }

    skidSmoke.clear();
    clearSkidMarks();
  };

  let trafficEnabled = true;

  const updateAroundPlayer = (
    playerZ: number,
    dt: number,
    isPlaying: boolean,
    _focusX = 0,
    focusZ = playerZ
  ) => {
    lastPlayerZ = playerZ;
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
      updatePhChunkVertices(chunks[u.index], u.startZ);
    }

    lastAnchorZ = anchorZ;
    syncSceneryAround(anchorZ);

    const recycleBehindZ = playerZ + 38;
    const recycleAheadZ = playerZ - 290;

    // Update Philippine traffic vehicles (oncoming-only in Race Mode!)
    if (trafficEnabled) {
      for (let i = 0; i < phVehicles.length; i++) {
        const v = phVehicles[i];
        if (v.bumpCooldown > 0) v.bumpCooldown = Math.max(0, v.bumpCooldown - dt);
        if (isPlaying) {
          v.z -= v.speedMps * dt;
          v.wheelAngle += (Math.abs(v.speedMps) * dt) / 0.33;
          if (!v.lodEntry || v.lodEntry.currentTier === 0) {
            for (const w of v.built.wheels) {
              w.rotation.x = -v.wheelAngle;
            }
          }
          if (v.z > recycleBehindZ || v.z < recycleAheadZ - 35) {
            v.z = playerZ - (240 + Math.random() * 55);
            v.nearMissed = false;
          }
        }
        positionVehicle(v);
      }
    }

    // Update NPC cyclists (Free Roam only, gated by Disable Traffic toggle)
    if (trafficEnabled) {
      for (let i = 0; i < npcCyclists.length; i++) {
        const npc = npcCyclists[i];
        if (npc.bumpCooldown > 0) npc.bumpCooldown = Math.max(0, npc.bumpCooldown - dt);
        if (isPlaying) {
          const gradePct = getPhilippinesGradePercent(npc.z);
          const gradeFactor =
            gradePct >= 0
              ? Math.max(0.55, 1 - gradePct * (npc.built.kind === 'mtb' ? 0.032 : 0.048))
              : Math.min(1.65, 1 + -gradePct * 0.055);
          npc.speedMps = npc.baseSpeedMps * gradeFactor;
          npc.z -= npc.speedMps * dt;
          const wDelta = (npc.speedMps * dt) / npc.built.wheelRadius;
          npc.wheelAngle += wDelta;
          npc.crankAngle += wDelta * 0.48;
          if (!npc.lodEntry || npc.lodEntry.currentTier === 0) {
            npc.built.frontWheel.rotation.x = -npc.wheelAngle;
            npc.built.rearWheel.rotation.x = -npc.wheelAngle;
            npc.built.crankGroup.rotation.x = -npc.crankAngle;
            npc.built.leftThigh.rotation.x = 0.35 + Math.sin(npc.crankAngle) * 0.38;
            npc.built.rightThigh.rotation.x = 0.35 - Math.sin(npc.crankAngle) * 0.38;
          }
          if (npc.z > recycleBehindZ || npc.z < recycleAheadZ - 35) {
            npc.z = playerZ - (210 + Math.random() * 75);
          }
        }
        positionNpc(npc);
      }
    } else {
      for (let i = 0; i < npcCyclists.length; i++) {
        npcCyclists[i].built.group.visible = false;
      }
    }
  };

  // Unified LOD, Frustum & Terrain-Crest Occlusion Management
  const syncCameraOcclusion = (
    camera: THREE.Camera,
    frameDtSec?: number,
    isSoftwareGl = false
  ) => {
    lodManager.update(camera, frameDtSec, isSoftwareGl);
    lastCamZ = camera.position.z;
    lastCamY = camera.position.y;
    if (
      Math.abs(lastCamZ - lastSceneryCamZ) > 10 ||
      Math.abs(lastCamY - lastSceneryCamY) > 6
    ) {
      syncSceneryAround(lastAnchorZ, true);
    }

    const adaptiveScale = lodManager.getAdaptiveScale();
    const occludeChunks = lodManager.isOcclusionCullingEnabled();
    const chunkThresholds = lodManager.getThresholds('chunk');
    const maxChunkDist = chunkThresholds.cullMeters * adaptiveScale;
    const railDetailDist = chunkThresholds.lod1Meters * adaptiveScale;

    // 1. Road, guardrail LOD & terrain chunk visibility
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const dist = Math.abs(c.midZ - lastCamZ);
      let vis = dist < maxChunkDist;
      if (vis && dist >= 46) {
        vis = lodManager.evaluateFrustumSphere(c.midX, c.midY + 1.5, c.midZ, 56);
      }
      let roadVis = vis;
      let terrainVis = vis;
      if (vis && occludeChunks && dist > 170 * adaptiveScale) {
        roadVis = !isOccludedByTerrainCrest(lastCamZ, lastCamY, c.midZ, c.midY + 9.5);
      }
      if (vis && occludeChunks && dist > 95 * adaptiveScale) {
        terrainVis = !isOccludedByTerrainCrest(lastCamZ, lastCamY, c.midZ, c.midY + 6.5);
      }
      c.roadMesh.visible = roadVis;
      c.terrainMesh.visible = terrainVis;
      const showRails = roadVis && dist < railDetailDist;
      c.railLMesh.visible = showRails;
      c.railRMesh.visible = showRails;
    }

    // 2. Start/Finish Arch visibility
    const archDist = Math.abs(archGroup.position.z - lastCamZ);
    archGroup.visible =
      archDist < 290 * adaptiveScale &&
      lodManager.evaluateFrustumSphere(archGroup.position.x, archGroup.position.y + 3.0, archGroup.position.z, 14) &&
      (!occludeChunks ||
        !isOccludedByTerrainCrest(lastCamZ, lastCamY, archGroup.position.z, archGroup.position.y + 6.5));
  };

  // Pre-allocated draft candidate array so getDraftCandidates allocates zero objects per frame
  const draftCandidates: DraftCandidate[] = phVehicles.map((v) => ({
    category: v.built.category,
    z: v.z,
    laneOffsetX: v.laneOffsetX,
    halfWidth: v.built.halfWidth,
    halfLength: v.built.halfLength,
    speedMps: v.speedMps,
  }));

  const emptyDraftCandidates: DraftCandidate[] = [];

  const getDraftCandidates = (): DraftCandidate[] => {
    if (!trafficEnabled) return emptyDraftCandidates;
    for (let i = 0; i < phVehicles.length; i++) {
      const v = phVehicles[i];
      const dc = draftCandidates[i];
      dc.z = v.z;
      dc.laneOffsetX = v.laneOffsetX;
      dc.speedMps = v.speedMps;
    }
    return draftCandidates;
  };

  const syncRaceBotsStats = (playerStats: PlayerStats = DEFAULT_PLAYER_STATS) => {
    const total = raceBots.length;
    for (let i = 0; i < total; i++) {
      const bot = raceBots[i];
      const balanced = computeBalancedBotStats(playerStats, i, total);
      bot.baseSkill = balanced.baseSkill;
      bot.windResistanceStat = balanced.windResistance;
      bot.strengthStat = balanced.strength;
      bot.speedStat = balanced.speed;
      bot.isAceRival = balanced.isAceRival;
    }
  };

  const setEnvironment = (env: EnvironmentAtmosphere) => {
    phTex.wetRoadUniform.value = env.wetRoad01;
    roadMat.roughness = 0.78 - env.wetRoad01 * 0.54;
    roadMat.metalness = 0.06 + env.wetRoad01 * 0.28;
    lampMat.color.setHex(env.nightLights ? 0xfef08a : 0x64748b);
  };

  const setTrafficEnabled = (enabled: boolean) => {
    const effective = isRaceMode ? true : enabled;
    trafficEnabled = effective;
    for (let i = 0; i < phVehicles.length; i++) {
      const v = phVehicles[i];
      lodManager.setEntryHidden(v.lodEntry, !effective);
      v.built.group.visible = effective;
    }
    for (let i = 0; i < npcCyclists.length; i++) {
      const npc = npcCyclists[i];
      lodManager.setEntryHidden(npc.lodEntry, !effective);
      npc.built.group.visible = effective;
    }
  };

  const captureReplaySnapshot = (): WorldReplaySnapshot => ({
    phVehicles: phVehicles.map((v) => ({
      z: v.z,
      speedMps: v.speedMps,
      wheelAngle: v.wheelAngle,
    })),
    npcCyclists: npcCyclists.map((n) => ({
      z: n.z,
      speedMps: n.speedMps,
      wheelAngle: n.wheelAngle,
      crankAngle: n.crankAngle,
    })),
    raceBots: isRaceMode
      ? raceBots.map((b) => ({
          z: b.z,
          lateralOffset: b.lateralOffset,
          speedMps: b.speedMps,
          wheelAngle: b.wheelAngle,
          crankAngle: b.crankAngle,
          steerAngle: b.steerAngle,
          leanAngle: b.leanAngle,
          bikeRockAngle: b.bikeRockAngle,
          cogIndex: b.cogIndex,
          sprintIntensity: b.sprintIntensity,
          aeroIntensity: b.aeroIntensity,
          tuckIntensity: b.tuckIntensity,
          ragdollActive: b.ragdollTimer > 0,
          ragdollSeed: b.ragdollSeed,
        }))
      : undefined,
    escortMotos: isRaceMode
      ? escortMotos.map((m) => ({
          z: m.z,
          laneOffsetX: m.laneOffsetX,
          speedMps: m.speedMps,
          wheelAngle: m.wheelAngle,
        }))
      : undefined,
  });

  const applyReplaySnapshot = (snap: WorldReplaySnapshot) => {
    if (snap.phVehicles) {
      for (let i = 0; i < Math.min(phVehicles.length, snap.phVehicles.length); i++) {
        const v = phVehicles[i];
        const s = snap.phVehicles[i];
        v.z = s.z;
        v.speedMps = s.speedMps;
        v.wheelAngle = s.wheelAngle;
        positionVehicle(v);
        for (const w of v.built.wheels) {
          w.rotation.x = -v.wheelAngle;
        }
      }
    }
    if (snap.npcCyclists) {
      for (let i = 0; i < Math.min(npcCyclists.length, snap.npcCyclists.length); i++) {
        const npc = npcCyclists[i];
        const s = snap.npcCyclists[i];
        npc.z = s.z;
        npc.speedMps = s.speedMps;
        npc.wheelAngle = s.wheelAngle;
        npc.crankAngle = s.crankAngle;
        positionNpc(npc);
        npc.built.frontWheel.rotation.x = -npc.wheelAngle;
        npc.built.rearWheel.rotation.x = -npc.wheelAngle;
        npc.built.crankGroup.rotation.x = -npc.crankAngle;
        npc.built.leftThigh.rotation.x = 0.35 + Math.sin(npc.crankAngle) * 0.38;
        npc.built.rightThigh.rotation.x = 0.35 - Math.sin(npc.crankAngle) * 0.38;
      }
    }
    if (isRaceMode && snap.raceBots) {
      for (let i = 0; i < Math.min(raceBots.length, snap.raceBots.length); i++) {
        const bot = raceBots[i];
        const s = snap.raceBots[i];
        bot.z = s.z;
        bot.lateralOffset = s.lateralOffset;
        bot.speedMps = s.speedMps;
        bot.wheelAngle = s.wheelAngle;
        bot.crankAngle = s.crankAngle;
        bot.steerAngle = s.steerAngle;
        bot.leanAngle = s.leanAngle;
        bot.bikeRockAngle = s.bikeRockAngle;
        bot.cogIndex = s.cogIndex;
        bot.sprintIntensity = s.sprintIntensity;
        bot.aeroIntensity = s.aeroIntensity;
        bot.tuckIntensity = s.tuckIntensity;
        bot.ragdollTimer = s.ragdollActive ? 1 : 0;
        bot.ragdollSeed = s.ragdollSeed;
      }
      syncRaceBotsVisuals(0.016, 0, false);
    }
    if (isRaceMode && snap.escortMotos) {
      for (let i = 0; i < Math.min(escortMotos.length, snap.escortMotos.length); i++) {
        const moto = escortMotos[i];
        const s = snap.escortMotos[i];
        moto.z = s.z;
        moto.laneOffsetX = s.laneOffsetX;
        moto.speedMps = s.speedMps;
        moto.wheelAngle = s.wheelAngle;
        const cx = getPhilippinesRoadCenterX(moto.z);
        const cy = getPhilippinesElevationY(moto.z);
        const yaw = getPhilippinesYawAngle(moto.z);
        const pitch = getPhilippinesPitchAngle(moto.z);
        moto.group.position.set(cx + moto.laneOffsetX, cy, moto.z);
        moto.group.rotation.set(pitch, yaw, 0, 'YXZ');
        for (const w of moto.wheels) {
          w.rotation.x = -moto.wheelAngle;
        }
      }
    }
  };

  resetWorld(0);
  applySmoothShading(root);

  return {
    mapId: isRaceMode ? 'philippines-race' : 'philippines',
    isRaceMode,
    root,
    chunks: [],
    cars: [],
    phVehicles,
    npcCyclists,
    raceBots,
    escortMotos,
    getDraftCandidates,
    getLodStats: () => lodManager.getStats(),
    syncCameraOcclusion,
    setRenderOptions: (opts) => {
      lodManager.setRenderOptions(opts);
      if (opts.particlesQuality) skidSmoke.setQuality(opts.particlesQuality);
    },
    setEnvironment,
    setTrafficEnabled,
    captureReplaySnapshot,
    applyReplaySnapshot,
    updateAroundPlayer,
    syncRaceBotsVisuals,
    syncRaceBotsStats,
    updateEscortMotos,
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
