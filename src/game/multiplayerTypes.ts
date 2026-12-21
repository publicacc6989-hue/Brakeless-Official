import {
  normalizeCharacterVariantId,
  type BikeCategory,
  type BikeConfig,
  type MapId,
  type MultiplayerPlayerLod,
} from './types.ts';

export const MP_ROOM_MIN_PLAYERS_FLOOR = 4;
export const MP_ROOM_MAX_PLAYERS_CAP = 15;
export const MP_MAP_ID: MapId = 'city';
export const MP_CHAT_MAX_MESSAGES = 40;
export const MP_CHAT_MAX_LENGTH = 160;
export const MP_ROOM_NAME_MAX_LENGTH = 32;
export const MP_ROOM_PASSWORD_MAX_LENGTH = 32;
export const MP_DISCONNECT_GRACE_MS = 35_000;

export interface MultiplayerBikeAppearance {
  category: BikeCategory;
  frameset: string;
  mtbFrameset: string;
  frameColor: string;
  accentColor: string;
  wheelset: string;
  mtbWheelset: string;
  handlebar: string;
  mtbHandlebar: string;
  jerseyId: string;
  helmetColor: string;
  characterVariant?: string;
}

export interface MultiplayerPlayerTransform {
  x: number;
  y: number;
  z: number;
  heading: number;
  speedMps: number;
  crankAngle: number;
  wheelAngle: number;
  steerAngle: number;
  leanAngle: number;
  sprintAmount: number;
  isPedaling: boolean;
  isSkidding: boolean;
  wheeliePitchRad: number;
}

export interface MultiplayerPlayerState extends MultiplayerPlayerTransform {
  clientId: string;
  name: string;
  betaSlot?: number;
  rankName?: string;
  updatedAtMs: number;
  appearance: MultiplayerBikeAppearance;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  hostClientId: string;
  hostName: string;
  mapId: 'city';
  playerCount: number;
  minPlayers: number;
  maxPlayers: number;
  isPrivate: boolean;
  status: 'waiting' | 'active';
  createdAtMs: number;
}

export interface MultiplayerChatMessage {
  id: string;
  roomId: string;
  clientId: string;
  senderName: string;
  text: string;
  createdAtMs: number;
  system?: boolean;
}

export interface MultiplayerRoomDetail {
  summary: MultiplayerRoomSummary;
  players: MultiplayerPlayerState[];
  chat: MultiplayerChatMessage[];
}

export type MultiplayerLodTier = 'full' | 'lod' | 'culled';

export interface PlayerLodThresholdProfile {
  id: MultiplayerPlayerLod;
  label: string;
  shortLabel: string;
  description: string;
  fullDetailDistM: number;
  cullDistM: number;
  maxFullDetailPlayers: number;
}

export const PLAYER_LOD_PROFILES: Record<MultiplayerPlayerLod, PlayerLodThresholdProfile> = {
  aggressive: {
    id: 'aggressive',
    label: 'Aggressive',
    shortLabel: 'Aggressive',
    description: 'Strict distance culling & low-poly LODs past 22m for highest FPS in 15-player rooms.',
    fullDetailDistM: 22,
    cullDistM: 70,
    maxFullDetailPlayers: 3,
  },
  moderate: {
    id: 'moderate',
    label: 'Moderate (Default)',
    shortLabel: 'Moderate',
    description: 'Full rider detail out to 42m with simplified silhouettes up to 120m.',
    fullDetailDistM: 42,
    cullDistM: 120,
    maxFullDetailPlayers: 6,
  },
  ease: {
    id: 'ease',
    label: 'Ease',
    shortLabel: 'Ease',
    description: 'Generous 75m full rider detail & 190m visibility range.',
    fullDetailDistM: 75,
    cullDistM: 190,
    maxFullDetailPlayers: 10,
  },
  off: {
    id: 'off',
    label: 'Off',
    shortLabel: 'Off',
    description: 'Always renders full-detail bikes and riders for every connected player.',
    fullDetailDistM: Number.POSITIVE_INFINITY,
    cullDistM: Number.POSITIVE_INFINITY,
    maxFullDetailPlayers: MP_ROOM_MAX_PLAYERS_CAP,
  },
};

export const MIN_MP_LOD_DISTANCE_M = 0.5;
export const MAX_MP_LOD_DISTANCE_M = 200;

export function clampMultiplayerLodDistanceM(raw: unknown, fallback = 42): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  if (n > MAX_MP_LOD_DISTANCE_M) return Number.POSITIVE_INFINITY;
  return Math.max(MIN_MP_LOD_DISTANCE_M, Math.min(MAX_MP_LOD_DISTANCE_M, Number(n.toFixed(1))));
}

export function normalizeMultiplayerPlayerLod(raw: unknown): MultiplayerPlayerLod {
  if (raw === 'moderate' || raw === 'ease' || raw === 'off' || raw === 'aggressive') {
    return raw;
  }
  return 'aggressive';
}

export function computeRemotePlayerLodTier(params: {
  lodMode: MultiplayerPlayerLod;
  distanceM: number;
  rankByDistance: number;
  lodDistanceMOverride?: number;
}): MultiplayerLodTier {
  const mode = normalizeMultiplayerPlayerLod(params.lodMode);
  if (mode === 'off') return 'full';
  const dist = Number.isFinite(params.distanceM) ? Math.max(0, params.distanceM) : 0;
  if (typeof params.lodDistanceMOverride === 'number') {
    if (!Number.isFinite(params.lodDistanceMOverride) || params.lodDistanceMOverride > MAX_MP_LOD_DISTANCE_M) {
      return 'full';
    }
    const fullDist = Math.max(MIN_MP_LOD_DISTANCE_M, Math.min(MAX_MP_LOD_DISTANCE_M, params.lodDistanceMOverride));
    const cullDist = Math.max(45, fullDist * 2.8);
    if (dist > cullDist) return 'culled';
    return dist <= fullDist ? 'full' : 'lod';
  }
  const profile = PLAYER_LOD_PROFILES[mode];
  if (dist > profile.cullDistM) return 'culled';
  if (dist <= profile.fullDetailDistM && params.rankByDistance < profile.maxFullDetailPlayers) {
    return 'full';
  }
  return 'lod';
}

export function extractBikeAppearance(cfg: BikeConfig): MultiplayerBikeAppearance {
  return {
    category: cfg.category === 'mtb' ? 'mtb' : 'fixie',
    frameset: String(cfg.frameset || 'tsunami-snm100').slice(0, 48),
    mtbFrameset: String(cfg.mtbFrameset || 'nandor-hardtail').slice(0, 48),
    frameColor: String(cfg.frameColor || '#dc2626').slice(0, 16),
    accentColor: String(cfg.accentColor || '#f59e0b').slice(0, 16),
    wheelset: String(cfg.wheelset || 'alloy-track').slice(0, 48),
    mtbWheelset: String(cfg.mtbWheelset || 'ffwd-carbon-mtb').slice(0, 48),
    handlebar: String(cfg.handlebar || 'dropbar-1').slice(0, 48),
    mtbHandlebar: String(cfg.mtbHandlebar || 'mtb-riser-760').slice(0, 48),
    jerseyId: String(cfg.rider?.jerseyId || 'apex-factory-red').slice(0, 48),
    helmetColor: String(cfg.rider?.helmetColor || '#f8fafc').slice(0, 16),
    characterVariant: normalizeCharacterVariantId(cfg.rider?.characterVariant),
  };
}
