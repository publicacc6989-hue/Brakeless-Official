import type { MapId } from './types';

export interface MapLoadingStage {
  atProgress01: number;
  status: string;
}

export interface MapLoadingProfile {
  mapId: MapId;
  title: string;
  subtitle: string;
  detailBadge: string;
  detailSummary: string;
  minDurationMs: number;
  cachedDurationMs: number;
  stages: MapLoadingStage[];
}

export const MAP_LOADING_PROFILES: Record<MapId, MapLoadingProfile> = {
  mountain: {
    mapId: 'mountain',
    title: 'Alpine Pass',
    subtitle: 'High-Speed Mountain Touge',
    detailBadge: 'Standard Detail',
    detailSummary: 'Downhill alpine highway · Roadside streetlights · Dynamic traffic',
    minDurationMs: 480,
    cachedDurationMs: 420,
    stages: [
      { atProgress01: 0, status: 'Surveying alpine switchbacks…' },
      { atProgress01: 0.4, status: 'Paving downhill asphalt & guardrails…' },
      { atProgress01: 0.78, status: 'Lighting mountain pass & traffic…' },
    ],
  },
  'swiss-alps': {
    mapId: 'swiss-alps',
    title: 'Swiss Alps',
    subtitle: 'PBR Glacier Pass · Volumetric Clouds',
    detailBadge: 'Ultra PBR · Unlimited Terrain & LOD Trees',
    detailSummary: 'High-altitude Swiss peaks · PBR HDRI · Volumetric clouds · Baked env shadows',
    minDurationMs: 650,
    cachedDurationMs: 420,
    stages: [
      { atProgress01: 0, status: 'Generating Swiss Alps elevation topology…' },
      { atProgress01: 0.38, status: 'Baking alpine hillshade shadows & PBR HDRI…' },
      { atProgress01: 0.74, status: 'Streaming fir tree LODs & volumetric clouds…' },
    ],
  },
  alleycat: {
    mapId: 'alleycat',
    title: 'Manila Alleycat',
    subtitle: '6-Lane Highway · Gridlock & Filtering',
    detailBadge: 'High Urban Detail',
    detailSummary: '6-lane urban corridor · Dense city blocks · Gridlock traffic',
    minDurationMs: 780,
    cachedDurationMs: 650,
    stages: [
      { atProgress01: 0, status: 'Mapping 6-lane Manila avenue…' },
      { atProgress01: 0.38, status: 'Constructing city blocks & storefronts…' },
      { atProgress01: 0.74, status: 'Spawning gridlock traffic & riders…' },
    ],
  },
  philippines: {
    mapId: 'philippines',
    title: 'Philippines',
    subtitle: 'Free Roam Highway & Mountain',
    detailBadge: 'Very High Detail · 3.6km Circuit',
    detailSummary: 'Median highway · Rolling climbs · Roadside scenery & traffic',
    minDurationMs: 1050,
    cachedDurationMs: 800,
    stages: [
      { atProgress01: 0, status: 'Surveying 3.6km highway & climbs…' },
      { atProgress01: 0.36, status: 'Placing median lighting & roadside trees…' },
      { atProgress01: 0.74, status: 'Populating highway traffic & NPCs…' },
    ],
  },
  'philippines-race': {
    mapId: 'philippines-race',
    title: 'Criterium Race',
    subtitle: 'The Real Challenge · MTBs Only',
    detailBadge: 'Ultra Race Detail · 10 Bots & 6 Motos',
    detailSummary: '3.6km criterium circuit · 10 MTB rivals · 6 escort motos · Wind aero',
    minDurationMs: 1350,
    cachedDurationMs: 950,
    stages: [
      { atProgress01: 0, status: 'Building 3.6km criterium race circuit…' },
      { atProgress01: 0.34, status: 'Assembling 10 MTB rivals & 6 escort motos…' },
      { atProgress01: 0.72, status: 'Calibrating wind physics & drafting peloton…' },
    ],
  },
  'drag-sprint': {
    mapId: 'drag-sprint',
    title: '200m Drag Sprint',
    subtitle: 'Seaside Duel · Fixies Only',
    detailBadge: 'Fixies Only · 200m Strip',
    detailSummary: 'Narrow seaside road · Rocky mountain cliff · Starting-line holders',
    minDurationMs: 420,
    cachedDurationMs: 320,
    stages: [
      { atProgress01: 0, status: 'Surveying 200m seaside drag strip…' },
      { atProgress01: 0.45, status: 'Sculpting coastal rock cliff & ocean swells…' },
      { atProgress01: 0.8, status: 'Positioning starting-line bike holders…' },
    ],
  },
  lcg3: {
    mapId: 'lcg3',
    title: 'LCG3 Mega World',
    subtitle: 'Massive 3D GLB Open World',
    detailBadge: 'Mega World · 21 MB · 1.17M Tris',
    detailSummary: '2,160 textures · Triangle collision hash · Horizon occlusion culling',
    minDurationMs: 1600,
    cachedDurationMs: 650,
    stages: [
      { atProgress01: 0, status: 'Connecting to LCG3 world chunks…' },
      { atProgress01: 0.58, status: 'Decoding 2,160 GLB city textures…' },
      { atProgress01: 0.85, status: 'Indexing 1.17M collision triangles & occluders…' },
      { atProgress01: 0.96, status: 'Warming LCG3 viewport & shaders…' },
    ],
  },
  city: {
    mapId: 'city',
    title: 'New York City',
    subtitle: 'Open World · Optimized Streamed GLB',
    detailBadge: 'Streamed · 87 Chunks · Unlit',
    detailSummary: 'Frustum & Hi-Z occlusion culling · Off-screen chunk loading · WebP textures',
    minDurationMs: 900,
    cachedDurationMs: 420,
    stages: [
      { atProgress01: 0, status: 'Fetching City map manifest…' },
      { atProgress01: 0.2, status: 'Streaming spawn district chunks…' },
      { atProgress01: 0.82, status: 'Indexing road & building collisions…' },
      { atProgress01: 0.94, status: 'Decoding city WebP textures…' },
    ],
  },
};

export function getMapLoadingProfile(mapId: MapId): MapLoadingProfile {
  return MAP_LOADING_PROFILES[mapId] ?? MAP_LOADING_PROFILES.mountain;
}

export interface StagedLoadInput {
  profile: MapLoadingProfile;
  elapsedMs: number;
  realReady: boolean;
  realProgress01: number;
  realStatus?: string;
  isWarmCache?: boolean;
}

export interface StagedLoadOutput {
  progress01: number;
  status: string;
  canEnterWorld: boolean;
}

export function computeStagedLoadState(input: StagedLoadInput): StagedLoadOutput {
  const {
    profile,
    elapsedMs,
    realReady,
    realProgress01,
    realStatus,
    isWarmCache = false,
  } = input;

  const targetMs = Math.max(
    1,
    isWarmCache ? profile.cachedDurationMs : profile.minDurationMs
  );
  const clampedElapsed = Math.max(0, elapsedMs);
  const timeFrac = Math.min(1, clampedElapsed / targetMs);
  const clampedReal = Math.max(0, Math.min(1, realProgress01));

  let progress01: number;
  const usesRealStreamProgress = profile.mapId === 'lcg3' || profile.mapId === 'city';
  if (usesRealStreamProgress && !isWarmCache) {
    if (realReady) {
      progress01 = timeFrac >= 1 ? 1 : 0.95 + 0.05 * timeFrac;
    } else {
      // Follow real chunk download + GLB parse/decode smoothly, capped just below 100% until ready
      const pacedFloor = Math.min(0.12, timeFrac * 0.12);
      progress01 = Math.min(0.95, Math.max(pacedFloor, clampedReal * 0.95));
    }
  } else {
    progress01 = realReady ? timeFrac : Math.min(0.88, timeFrac * 0.88);
  }

  let status = profile.stages[0]?.status ?? 'Loading map…';
  for (let i = 0; i < profile.stages.length; i++) {
    if (progress01 >= profile.stages[i].atProgress01) {
      status = profile.stages[i].status;
    }
  }

  if (usesRealStreamProgress && !isWarmCache && !realReady && realStatus) {
    status = realStatus;
  } else if (realReady && progress01 >= 0.999) {
    status = `Entering ${profile.title}…`;
  }

  return {
    progress01,
    status,
    canEnterWorld: realReady && timeFrac >= 1,
  };
}
