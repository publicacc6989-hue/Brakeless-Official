import type { MapId } from './types.ts';

export type MapStudioObjectKind =
  | 'mesh'
  | 'light'
  | 'water'
  | 'spawn'
  | 'effects';

export type MapStudioTransformMode = 'translate' | 'rotate' | 'scale';
export type MapStudioTransformSpace = 'world' | 'local';
export type MapStudioLightType = 'sun' | 'directional' | 'point';
export type MapStudioLeftTab =
  | 'meshes'
  | 'highway'
  | 'textures'
  | 'polyhaven'
  | 'lighting'
  | 'environment';
export type MapStudioSkyPreset =
  | 'swiss-day'
  | 'golden-alps'
  | 'moonlit-alps'
  | 'overcast';

export interface MapStudioTextureSlots {
  mapId?: string | null;
  normalMapId?: string | null;
  roughnessMapId?: string | null;
  metalnessMapId?: string | null;
  aoMapId?: string | null;
}

export interface MapStudioCsgBakedData {
  positions: number[];
  normals: number[];
  uvs: number[];
}

export interface MapStudioCsgSourceSnapshot {
  name: string;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  meshProps: MapStudioMeshProps;
}

export interface MapStudioMeshProps {
  assetId: string;
  colorHex: string;
  roughness: number;
  metalness: number;
  emissiveHex: string;
  emissiveIntensity: number;
  opacity: number;
  uvRepeat: [number, number];
  textureSlots: MapStudioTextureSlots;
  castBakedShadow: boolean;
  collidable: boolean;
  isNegated?: boolean;
  csgOperation?: 'union' | 'intersect' | 'subtract';
  csgBaked?: MapStudioCsgBakedData;
  csgSources?: MapStudioCsgSourceSnapshot[];
}

export interface MapStudioLightProps {
  lightType: MapStudioLightType;
  colorHex: string;
  intensity: number;
  distance: number;
  decay: number;
  azimuthDeg: number;
  elevationDeg: number;
  castShadow: boolean;
}

export interface MapStudioWaterProps {
  sizeX: number;
  sizeZ: number;
  colorHex: string;
  deepColorHex: string;
  opacity: number;
  roughness: number;
  reflectivity: number;
  waveSpeed: number;
  waveHeight: number;
}

export interface MapStudioSpawnProps {
  headingDeg: number;
  role: 'player' | 'checkpoint' | 'bot';
  laneOffsetX: number;
}

export interface MapStudioEffectsProps {
  cloudsEnabled: boolean;
  cloudCoverage: number;
  cloudDensity: number;
  cloudAltitude: number;
  cloudSpeed: number;
  fogEnabled: boolean;
  fogColorHex: string;
  fogDensity: number;
  exposure: number;
  ambientIntensity: number;
  particlesKind: 'none' | 'snow' | 'pollen' | 'dust';
  particleDensity: number;
}

export interface MapStudioObject {
  id: string;
  name: string;
  kind: MapStudioObjectKind;
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  meshProps?: MapStudioMeshProps;
  lightProps?: MapStudioLightProps;
  waterProps?: MapStudioWaterProps;
  spawnProps?: MapStudioSpawnProps;
  effectsProps?: MapStudioEffectsProps;
}

export interface MapStudioMeshAsset {
  id: string;
  name: string;
  category: 'shapes' | 'alpine' | 'foliage' | 'props' | 'imported' | 'polyhaven';
  sourceKind: 'builtin' | 'imported' | 'polyhaven';
  builtinKey?: string;
  polyhavenId?: string;
  format?: 'glb' | 'gltf' | 'obj';
  payloadData?: string;
  payloadUrl?: string;
  previewColorHex?: string;
  thumbnailUrl?: string;
  createdAt: string;
}

export interface MapStudioTextureAsset {
  id: string;
  name: string;
  category: 'terrain' | 'foliage' | 'road' | 'imported' | 'polyhaven';
  sourceKind: 'builtin' | 'imported' | 'polyhaven';
  builtinKey?: string;
  polyhavenId?: string;
  dataUri?: string;
  payloadUrl?: string;
  previewHex?: string;
  thumbnailUrl?: string;
  createdAt: string;
}

export interface MapStudioScene {
  id: string;
  mapId: MapId;
  name: string;
  waterLevel: number;
  skyPreset: MapStudioSkyPreset;
  objects: MapStudioObject[];
  updatedAt: string;
}
