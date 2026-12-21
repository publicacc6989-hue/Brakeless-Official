import type { CustomHudLayout } from './hudLayout';

export type MapId = 'mountain' | 'swiss-alps' | 'alleycat' | 'philippines' | 'philippines-race' | 'drag-sprint' | 'lcg3' | 'city';

export const PAYING_MAP_IDS: ReadonlySet<MapId> = new Set<MapId>([
  'mountain',
  'philippines-race',
  'drag-sprint',
]);

export function isPayingMap(mapId: MapId): boolean {
  return PAYING_MAP_IDS.has(mapId);
}

export function isNonPayingMap(mapId: MapId): boolean {
  return !PAYING_MAP_IDS.has(mapId);
}

export const RACE_MAP_IDS: ReadonlySet<MapId> = new Set<MapId>([
  'philippines-race',
  'drag-sprint',
]);

export function isRaceMap(mapId: MapId): boolean {
  return RACE_MAP_IDS.has(mapId);
}

export function isTrafficDisabledForMap(mapId: MapId, disableTraffic?: boolean): boolean {
  return Boolean(disableTraffic) && !isRaceMap(mapId);
}

export type BikeCategory = 'fixie' | 'mtb';
export type WeatherType = 'clear' | 'sunny-hot' | 'rain' | 'windy';
export type ChainStyleId = 'standard' | 'olive';

export type FramesetId = 'tsunami-snm100' | 'custom';

export type TsunamiColorwayId = 'red' | 'purple' | 'white' | 'rose-pink' | 'black';

export type MtbFramesetId =
  | 'elves-nandor'
  | 'mountainpeak-everest'
  | 'tanke-tk5';

export type FixieForkId = 'stock' | `custom:${string}`;

export type MtbForkId =
  | 'enchanted-gravel-27'
  | 'hassns-rigid-fork'
  | 'kocevlo-gravel-fork'
  | `custom:${string}`;

export type MtbCranksetId =
  | 'mtb-ixf'
  | 'mtb-sram-sx'
  | 'mtb-shimano-deore'
  | 'mtb-shimano-cues'
  | 'mtb-shimano-slx'
  | `custom:${string}`;

export type MtbHandlebarId =
  | 'mtb-flat-straight'
  | 'mtb-sweepback'
  | 'mtb-riser-low'
  | 'mtb-riser-high'
  | 'mtb-integrated-cockpit'
  | 'custom'
  | `custom:${string}`;

export type MtbWheelSizeId = '26er' | '27.5er' | '29er';

export type MtbWheelsetId =
  | 'mtb-ffwd-carbon'
  | 'mtb-dt-alloy'
  | 'mtb-koozer-stealth'
  | 'mtb-mavic-race'
  | `custom:${string}`;

export type WheelsetId =
  | 'trispoke-disc'
  | 'dual-disc'
  | 'four-spoke-track'
  | 'five-spoke-88'
  | 'six-spoke-mag'
  | 'deep-carbon-88'
  | 'machined-42mm'
  | 'classic-alloy-28h'
  | `custom:${string}`;

export type CranksetId =
  | 'weapon-musashi'
  | 'skeace-powerpoint'
  | 'cybrei-carbon'
  | 'aero-disc'
  | 'cnc-5arm'
  | 'direct-4arm'
  | 'omnim-hollow'
  | 'classic-fluted'
  | `custom:${string}`;

export type HandlebarId =
  | 'bullhorn-1'
  | 'dropbar-1'
  | 'dropbar-2-velobike-skat'
  | 'ttbar-1'
  | 'custom'
  | `custom:${string}`;

export type StemId = 'stem-1' | `custom:${string}`;

export type HelmetStyleId =
  | 'none'
  | 'aero-road'
  | 'vented-race'
  | 'alleycat-skate'
  | 'tt-aero-shell'
  | 'mtb-trail-visor';

export type ShadesStyleId =
  | 'none'
  | 'speed-shield'
  | 'razor-blade'
  | 'aviator-wire'
  | 'retro-wayfarer'
  | 'endurance-wrap';

export type JerseyId =
  | 'apex-factory-red'
  | 'mondrian-track'
  | 'manila-alleycat-gold'
  | 'obsidian-carbon-pro'
  | 'alpine-polka-kom'
  | 'sprint-emerald'
  | 'sunset-grad-orange'
  | 'manila-jeepney-pop'
  | 'cyber-cyan-grid'
  | 'keirin-njs-stripe'
  | 'pearl-world-champ'
  | 'velodrome-checker'
  | 'stealth-camo-grey'
  | 'cobalt-race-club'
  | 'crimson-lightning'
  | 'acid-volt-crit'
  | 'vintage-wool-navy'
  | 'sakura-blush-pro'
  | 'emerald-olive-utility'
  | 'tie-dye-street'
  | 'tartan-messenger'
  | 'gold-championship';

export type PedalStyleId = 'platform-clean' | 'velcro-straps' | 'toe-cages' | `custom:${string}`;

export type CharacterVariantId =
  | 'default'
  | 'cyclist-1'
  | 'cyclist-2'
  | 'cyclist-3'
  | `custom:${string}`;

export type TireStyleId =
  | 'stealth-black'
  | 'tan-wall'
  | 'accent-stripe'
  | 'white-wall'
  | 'red-line';

export interface GearRatioOption {
  id: string;
  label: string;
  chainringTeeth: number;
  cogTeeth: number;
}

export type CableEndKey =
  | 'frontCableStart'
  | 'frontCableEnd'
  | 'rearBrakeHeadStart'
  | 'rearBrakeHeadEnd'
  | 'rearBrakeTailStart'
  | 'rearBrakeTailEnd'
  | 'shiftHeadStart'
  | 'shiftHeadEnd'
  | 'shiftTailStart'
  | 'shiftTailEnd';

export interface FitmentConfig {
  frameX: number;
  frameY: number;
  frameZ: number;
  frontWheelX: number;
  frontWheelY: number;
  frontWheelZ: number;
  rearWheelX: number;
  rearWheelY: number;
  rearWheelZ: number;
  crankX: number;
  crankY: number;
  crankZ: number;
  saddleX: number;
  saddleY: number;
  saddleZ: number;
  seatpostBaseX: number;
  seatpostBaseY: number;
  seatpostBaseZ: number;
  stemX: number;
  stemY: number;
  stemZ: number;
  stemRotX: number;
  stemRotY: number;
  stemRotZ: number;
  stemScaleX: number;
  stemScaleY: number;
  stemScaleZ: number;
  forkX: number;
  forkY: number;
  forkZ: number;
  forkRotX: number;
  forkRotY: number;
  forkRotZ: number;
  forkScaleX: number;
  forkScaleY: number;
  forkScaleZ: number;
  forkPivotX: number;
  forkPivotY: number;
  forkPivotZ: number;
  forkPivotRotX: number;
  forkPivotRotY: number;
  forkPivotRotZ: number;
  handlebarX: number;
  handlebarY: number;
  handlebarZ: number;
  handlebarRotX: number;
  handlebarRotY: number;
  handlebarRotZ: number;
  standPitch: number;
  groundOffset: number;
  leftBrakeLeverX: number;
  leftBrakeLeverY: number;
  leftBrakeLeverZ: number;
  leftBrakeLeverRotX: number;
  leftBrakeLeverRotY: number;
  leftBrakeLeverRotZ: number;
  rightBrakeLeverX: number;
  rightBrakeLeverY: number;
  rightBrakeLeverZ: number;
  rightBrakeLeverRotX: number;
  rightBrakeLeverRotY: number;
  rightBrakeLeverRotZ: number;
  shifterX: number;
  shifterY: number;
  shifterZ: number;
  shifterRotX: number;
  shifterRotY: number;
  shifterRotZ: number;
  frontCableStartX: number;
  frontCableStartY: number;
  frontCableStartZ: number;
  frontCableStartRotX: number;
  frontCableStartRotY: number;
  frontCableStartRotZ: number;
  frontCableEndX: number;
  frontCableEndY: number;
  frontCableEndZ: number;
  frontCableEndRotX: number;
  frontCableEndRotY: number;
  frontCableEndRotZ: number;
  rearBrakeHeadStartX: number;
  rearBrakeHeadStartY: number;
  rearBrakeHeadStartZ: number;
  rearBrakeHeadStartRotX: number;
  rearBrakeHeadStartRotY: number;
  rearBrakeHeadStartRotZ: number;
  rearBrakeHeadEndX: number;
  rearBrakeHeadEndY: number;
  rearBrakeHeadEndZ: number;
  rearBrakeHeadEndRotX: number;
  rearBrakeHeadEndRotY: number;
  rearBrakeHeadEndRotZ: number;
  rearBrakeTailStartX: number;
  rearBrakeTailStartY: number;
  rearBrakeTailStartZ: number;
  rearBrakeTailStartRotX: number;
  rearBrakeTailStartRotY: number;
  rearBrakeTailStartRotZ: number;
  rearBrakeTailEndX: number;
  rearBrakeTailEndY: number;
  rearBrakeTailEndZ: number;
  rearBrakeTailEndRotX: number;
  rearBrakeTailEndRotY: number;
  rearBrakeTailEndRotZ: number;
  shiftHeadStartX: number;
  shiftHeadStartY: number;
  shiftHeadStartZ: number;
  shiftHeadStartRotX: number;
  shiftHeadStartRotY: number;
  shiftHeadStartRotZ: number;
  shiftHeadEndX: number;
  shiftHeadEndY: number;
  shiftHeadEndZ: number;
  shiftHeadEndRotX: number;
  shiftHeadEndRotY: number;
  shiftHeadEndRotZ: number;
  shiftTailStartX: number;
  shiftTailStartY: number;
  shiftTailStartZ: number;
  shiftTailStartRotX: number;
  shiftTailStartRotY: number;
  shiftTailStartRotZ: number;
  shiftTailEndX: number;
  shiftTailEndY: number;
  shiftTailEndZ: number;
  shiftTailEndRotX: number;
  shiftTailEndRotY: number;
  shiftTailEndRotZ: number;
}

export interface RiderCustomization {
  characterVariant?: CharacterVariantId;
  jerseyId: JerseyId;
  helmetId: HelmetStyleId;
  helmetColor: string;
  shadesId: ShadesStyleId;
  shadesTint: string;
  skinTone: string;
}

export type MtbHubSoundMode = 'stock' | 'custom';

export interface MtbHubConfig {
  mode: MtbHubSoundMode;
  customSoundId: string | null;
  customSoundName: string;
  durationSec: number; // Strictly <= 10s
  gain: number; // 0.2..2.0
  referenceSpeedKmh: number; // 15..45 km/h coasting calibration speed
}

export interface BikeConfig {
  category: BikeCategory;
  frameset: FramesetId;
  customFrameId: string | null;
  customHandlebarId: string | null;
  devBikeId?: string | null;
  fixieFork?: FixieForkId;
  wheelset: WheelsetId;
  crankset: CranksetId;
  handlebar: HandlebarId;
  handlebarColor: string;
  stem: StemId;
  stemColor: string;
  pedalStyle: PedalStyleId;
  tireStyle: TireStyleId;
  rearTailLight: boolean;
  discImageUrl: string;
  frameColor: string;
  tsunamiColorway: TsunamiColorwayId;
  accentColor: string;
  chainColor: string;
  chainStyle: ChainStyleId;
  gearRatioId: string;
  // Optional general custom GLB parts mapped by slot ('saddle', 'seatpost', 'leftBrakeLever', 'rightBrakeLever', 'shifter', 'frame') and extra multi-attach parts
  customPartIds?: Partial<Record<string, string>>;
  extraCustomParts?: string[];
  // MTB Crit 1x9 specification
  mtbFrameset: MtbFramesetId;
  mtbFork: MtbForkId;
  mtbCrankset: MtbCranksetId;
  mtbHandlebar: MtbHandlebarId;
  mtbWheelSize: MtbWheelSizeId;
  mtbWheelset: MtbWheelsetId;
  mtbChainringTeeth: number; // 1x only: 32..42T
  mtbCustomPaint: boolean;
  mtbHub: MtbHubConfig;
  chainSlack: number; // 0 (taut) .. 1 (loose street track slack)
  maxSteerAngleDeg: number; // 35..45 degrees max low-speed handlebar steer angle
  fitment: FitmentConfig;
  rider: RiderCustomization;
}

export type QualityLevel = 'low' | 'balanced' | 'high';
export type Lcg3LodMode = 'off' | 'balanced' | 'aggressive';
export type ControlScheme = 'auto' | 'touch' | 'keyboard';
export type CameraPreset =
  | 'chase'
  | 'low'
  | 'side'
  | 'cockpit'
  | 'firstperson'
  | 'chest'
  | 'orbit'
  | 'freecam';
export type SpeedUnit = 'kmh' | 'mph';
export type MultiplayerPlayerLod = 'aggressive' | 'moderate' | 'ease' | 'off';

export type ShadowQualityLevel = 'off' | 'low' | 'medium' | 'high';
export type ParticlesQualityLevel = 'low' | 'medium' | 'high';

export interface GameSettings {
  mapId: MapId;
  fpsTarget: 0 | 75 | 90 | 120; // 0 = uncapped/display refresh, minimum cap 75 FPS
  timeMinutes: number; // 0..1439 (lights ON 17:30..05:30)
  weather: WeatherType;
  mobileFullscreenLandscape: boolean;
  quality: QualityLevel;
  controlScheme: ControlScheme;
  cameraPreset: CameraPreset;
  cameraFov: number; // 45..95 degrees
  firstPersonFov: number; // 45..120 degrees
  chestMountFov: number; // 45..120 degrees
  cameraDistance: number; // 2.0..4.8 meters
  cameraHeight: number; // 0.8..2.4 meters
  freecamSpeed: number; // 0.001..100 speed multiplier for freecam movement
  speedUnit: SpeedUnit;
  soundEnabled: boolean;
  touchSensitivity: number;
  occlusionCulling: boolean;
  renderDistance: number;
  lcg3LodMode: Lcg3LodMode;
  lcg3LodDistance: number;
  multiplayerPlayerLod?: MultiplayerPlayerLod;
  multiplayerLodDistanceM?: number; // 0.5..200m slider, >=205 = Off/Unlimited
  shadowsEnabled: boolean;
  shadowQuality?: ShadowQualityLevel;
  shadowDistance: number; // 15..150 meters directional shadow frustum half-extent
  cityGraphicsEnabled?: boolean;
  bloomEnabled?: boolean;
  bloomStrength?: number; // 0..1.5
  sunraysEnabled?: boolean;
  dofEnabled?: boolean;
  reflectionsEnabled?: boolean;
  cloudsEnabled?: boolean;
  anisotropyLevel?: 1 | 2 | 4 | 8;
  renderScale?: number; // 0.6..1.0
  particlesQuality?: ParticlesQualityLevel;
  infiniteStamina: boolean;
  disableTraffic: boolean;
  wallpaperId?: string;
  hudLayout?: CustomHudLayout | null;
}

export type GamePhase = 'title' | 'loading' | 'playing' | 'paused' | 'gameover';
export type MenuModal =
  | 'none'
  | 'customize'
  | 'multiplayer'
  | 'settings'
  | 'stats'
  | 'framebuilder'
  | 'handlebarbuilder'
  | 'dev-code'
  | 'dev-studio'
  | 'dev-news';
export type SkidType = 'none' | 'long' | 'whip' | 'fishtail';

export interface HudTelemetry {
  speedKmh: number;
  cadenceRpm: number;
  gradePercent: number;
  distanceMeters: number;
  score: number;
  nearMisses: number;
  comboMultiplier: number;
  isSkidding: boolean;
  skidType: SkidType;
  isSprinting: boolean;
  isPedaling: boolean;
  fps: number;
  bikeCategory: BikeCategory;
  gearIndex: number; // 1..9 engaged physical cog for MTB
  targetGearIndex: number; // 1..9 XT shifter target cog (may be queued if stopped)
  cassetteTeeth: number;
  targetCassetteTeeth: number;
  chainringTeeth: number;
  isBraking: boolean;
  isReversing?: boolean;
  isCoasting: boolean;
  stamina: number; // 0..100
  staminaCooldown: boolean;
  staminaRecoverySec: number; // remaining cooldown seconds when exhausted
  staminaMaxCooldownSec: number; // 13s on MTB climbing gear .. 20s normal
  draftingActive: boolean;
  draftingVehicleLabel: string;
  draftingBonusPct: number;
  philippinesZone: string;
  critLap: number;
  // Environment & effects telemetry
  weather?: WeatherType;
  timeMinutes?: number;
  isNightLights?: boolean;
  windIntensity01?: number;
  isWindDucking?: boolean;
  isSlowMoRagdoll?: boolean;
  // Criterium Race telemetry
  isRaceMode?: boolean;
  raceCountdownSec?: number;
  raceRank?: number;
  raceTotalRiders?: number;
  raceRemainingMeters?: number;
  windSpeedKmh?: number;
  windLabel?: string;
  windExposed?: boolean;
  aeroEligible?: boolean;
  aeroActive?: boolean;
  finalBoostActive?: boolean;
  ragdollPenaltySec?: number;
  clashAlertSec?: number;
  breakawayGapMeters?: number;
  blockingActive?: boolean;
  worldLoading?: boolean;
  worldLoadProgress?: number;
  worldLoadStatus?: string;
  // Drag Sprint telemetry
  isDragSprint?: boolean;
  dragStage?: 'countdown' | 'launch' | 'racing' | 'finished';
  dragCountdownSec?: number;
  dragFalseStarts?: number;
  dragMaxFalseStarts?: number;
  dragPenaltyBannerText?: string;
  dragPlayerDistMeters?: number;
  dragOpponentDistMeters?: number;
  dragOpponentType?: 'bot' | 'player';
  dragOpponentName?: string;
  dragPromptSide?: 'left' | 'right' | null;
  dragPromptProgress01?: number;
  dragPromptId?: number;
  dragPerfectCount?: number;
  dragGoodCount?: number;
  dragMissCount?: number;
  dragStreak?: number;
  dragLastJudgment?: 'perfect' | 'good' | 'miss' | 'early' | null;
  dragHolderReleased?: boolean;
  freecamTilt?: number;
  // Hop, airborne & wheelie telemetry
  isAirborne?: boolean;
  hopCooldownSec?: number;
  isWheelie?: boolean;
  wheelieOutOfControl?: boolean;
  wheelieAngleDeg?: number;
}

export type FreecamControlKey =
  | 'fwd'
  | 'back'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'zoomIn'
  | 'zoomOut'
  | 'tiltLeft'
  | 'tiltRight';

export interface RunSummary {
  distanceMeters: number;
  topSpeedKmh: number;
  score: number;
  bestScore: number;
  nearMisses: number;
  skidPoints: number;
  reason: 'crash' | 'finish';
  finishMapId?: MapId;
  raceRank?: number;
  raceTotalRiders?: number;
  raceTimeSec?: number;
  rankPointsEarned?: number;
  skillPointsEarned?: number;
  cashEarned?: number;
  rankedUp?: boolean;
  newRankName?: string;
  dragWinner?: 'player' | 'opponent';
  dragWinReason?: 'finish' | 'false-start-dq' | 'opponent-false-start-dq' | 'opponent-left';
  dragPlayerTimeSec?: number | null;
  dragOpponentTimeSec?: number | null;
  dragOpponentName?: string;
  dragOpponentType?: 'bot' | 'player';
  dragFalseStarts?: number;
  dragPerfectCount?: number;
  dragGoodCount?: number;
  dragMissCount?: number;
}

export const MAPS: Array<{
  id: MapId;
  name: string;
  subtitle: string;
  widthLabel: string;
  description: string;
}> = [
  {
    id: 'mountain',
    name: 'Alpine Pass',
    subtitle: 'High-Speed Mountain Touge',
    widthLabel: 'Downhill · Streetlit Both Sides',
    description: 'Sweeping alpine switchbacks with roadside streetlights, construction zones, and slow-mo crash physics.',
  },
  {
    id: 'swiss-alps',
    name: 'Swiss Alps',
    subtitle: 'Schöllenen Open World · 1,135m ↔ 1,383m',
    widthLabel: 'Open World · Bidirectional · No Pay',
    description: 'Open-world alpine pass between 46.6152837°N, 8.5710536°E and 46.5969138°N, 8.5628433°E with real climbing & descending terrain, wide Reuss valley & river, dense MediaFire foliage, NPC cyclists, and toggleable traffic.',
  },
  {
    id: 'alleycat',
    name: 'Manila Alleycat',
    subtitle: '6-Lane Highway · Gridlock & Filtering',
    widthLabel: '6-Lane Highway · 3 Each Side',
    description: 'Packed 6-lane Manila urban highway jammed with bumper-to-bumper stopped and creeping traffic—filter fast between lanes.',
  },
  {
    id: 'philippines',
    name: 'Philippines',
    subtitle: 'Free Roam Highway & Mountain',
    widthLabel: 'Free Roam · 6-Lane Median Lit',
    description: 'Six-lane highway with center-median and roadside streetlights climbing into rolling mountain sweepers.',
  },
  {
    id: 'philippines-race',
    name: 'Criterium Race',
    subtitle: 'The Real Challenge · MTBs Only',
    widthLabel: 'Race · MTBs Only · 10 Bots',
    description: '3.6km Philippines criterium against 10 MTB rivals with dynamic wind, -3% drafting, solo Aero tuck, 6 escort motos, and peloton clashes.',
  },
  {
    id: 'drag-sprint',
    name: '200m Drag Sprint',
    subtitle: 'Seaside Duel · Fixies Only',
    widthLabel: 'Drag · Fixies Only · Live Queue / Bot',
    description: 'Minimalist 200m seaside coastal strip next to sheer rocky cliffs. Bike holders steady the start—time your launch and alternating pedal strokes cleanly.',
  },
  {
    id: 'lcg3',
    name: 'LCG3 Mega World',
    subtitle: 'Massive 3D GLB Open World',
    widthLabel: 'Open World · Custom GLB · Precise Collisions',
    description: 'Explore the massive LCG3 open-world GLB map with custom textures, precise mesh raycast collisions, occlusion culling, and fog render distance.',
  },
  {
    id: 'city',
    name: 'New York City',
    subtitle: 'Open World · Optimized Streamed GLB',
    widthLabel: 'Open World · Streamed Chunks · HDRI FX',
    description: 'Explore an optimized open-world New York City map with HDRI sky, dual shadows, bloom, sunrays, depth of field, and bike reflections.',
  },
];

export const FRAMESETS: Array<{
  id: FramesetId;
  name: string;
  material: string;
  weightKg: number;
  aeroBonus: number;
  factoryHex: string;
  description: string;
}> = [
  {
    id: 'tsunami-snm100',
    name: 'Tsunami SNM100',
    material: '6061-T6 · 3D GLB (5 Colorways)',
    weightKg: 6.9,
    aeroBonus: 1.08,
    factoryHex: '#dc2626',
    description: 'Authentic 3D Tsunami SNM100 6061-T6 alloy track frameset with smooth-welded junctions, Thomson seatpost, straight-blade fork, and 5 factory GLB colorways (Red, Purple, White, Rose Pink, Black).',
  },
];

export const WHEELSETS: Array<{
  id: WheelsetId;
  name: string;
  spec: string;
  gripBonus: number;
  rollBonus: number;
  description: string;
}> = [
  {
    id: 'trispoke-disc',
    name: 'Tri-Spoke + Carbon Disc',
    spec: 'Front 3-Blade · Rear Disc',
    gripBonus: 0.99,
    rollBonus: 1.09,
    description: '3-blade carbon front wheel paired with a full lenticular rear disc.',
  },
  {
    id: 'dual-disc',
    name: 'Dual Aero Carbon Disc',
    spec: 'Front + Rear Full Disc',
    gripBonus: 0.97,
    rollBonus: 1.11,
    description: 'Full front and rear carbon discs ready for custom 1:1 wheel decals.',
  },
  {
    id: 'four-spoke-track',
    name: 'Quad-Blade + 88mm Carbon',
    spec: 'Front 4-Blade · Rear 88mm',
    gripBonus: 1.01,
    rollBonus: 1.08,
    description: 'Wide-chord 4-spoke front aerospoke paired with a deep 88mm carbon rear rim.',
  },
  {
    id: 'five-spoke-88',
    name: '5-Spoke + 88mm Carbon',
    spec: 'Aero Composite · Bladed Rear',
    gripBonus: 1.03,
    rollBonus: 1.07,
    description: '5-spoke carbon front wheel matched with a deep 88mm rear aero rim.',
  },
  {
    id: 'six-spoke-mag',
    name: '6-Spoke Mag Aerowheels',
    spec: 'Dual 6-Spoke Cast Mag',
    gripBonus: 1.05,
    rollBonus: 1.04,
    description: 'Tokyo street-style 6-spoke cast magnesium wheels built to survive hard whip skids.',
  },
  {
    id: 'deep-carbon-88',
    name: 'HED 88mm Deep Track',
    spec: '20/24H Bladed Stainless',
    gripBonus: 1.06,
    rollBonus: 1.05,
    description: 'High-flange track hubs laced to 88mm deep carbon rims for downhill stability.',
  },
  {
    id: 'machined-42mm',
    name: 'SL42 Machined Track',
    spec: '42mm CNC Silver Brake-Track',
    gripBonus: 1.08,
    rollBonus: 1.02,
    description: 'Mid-depth V-section alloy rims with crisp machined silver sidewalls.',
  },
  {
    id: 'classic-alloy-28h',
    name: 'Weapon 30mm Alloy 28H',
    spec: 'CNC High-Flange Hubs',
    gripBonus: 1.09,
    rollBonus: 1.0,
    description: 'Crisp black anodized 30mm alloy rims built for aggressive corner skids.',
  },
];

export const CRANKSETS: Array<{
  id: CranksetId;
  name: string;
  bcd: string;
  stiffnessBonus: number;
  description: string;
}> = [
  {
    id: 'weapon-musashi',
    name: 'WEAPON Musashi 武藏',
    bcd: '144mm BCD · 48T Solid Aero',
    stiffnessBonus: 1.1,
    description: 'Gloss black solid aero disc crankset with Musashi calligraphy, brushed hub core, and MM spindle cap.',
  },
  {
    id: 'skeace-powerpoint',
    name: 'SKEACE Powerpoint 49T',
    bcd: '144mm BCD · 165mm Hollow',
    stiffnessBonus: 1.09,
    description: 'Constellation-etched aero chainring with geometric spider lattice and Powerpoint crank arms.',
  },
  {
    id: 'cybrei-carbon',
    name: 'CYBREI 3K Carbon',
    bcd: '4-Bolt Aero · Carbon Ring',
    stiffnessBonus: 1.12,
    description: '3K twill carbon aero chainring bolted to a CNC 4-arm spider with sculpted carbon cranks.',
  },
  {
    id: 'aero-disc',
    name: 'Aero Solid Disc Crank',
    bcd: '144mm BCD · 165mm',
    stiffnessBonus: 1.08,
    description: 'Solid aerodynamic spider with stiff 30mm spindle for high-cadence descents.',
  },
  {
    id: 'cnc-5arm',
    name: 'Weapon CNC 5-Arm',
    bcd: '144mm BCD · 167.5mm',
    stiffnessBonus: 1.05,
    description: 'Machined 7075 aluminum 5-arm track spider with clean cutouts.',
  },
  {
    id: 'direct-4arm',
    name: 'Direct-Drive 4-Arm',
    bcd: 'Asymmetric Aero · 170mm',
    stiffnessBonus: 1.07,
    description: 'Wide-arm sprint crankset engineered for heavy out-of-saddle torque.',
  },
  {
    id: 'omnim-hollow',
    name: 'Hollow-Forged Track',
    bcd: '144mm BCD · Deep Spider',
    stiffnessBonus: 1.09,
    description: 'Sculpted hollow-forged arms with reinforced outer chainring web.',
  },
  {
    id: 'classic-fluted',
    name: 'NJS Fluted Forged',
    bcd: '144mm BCD · 165mm',
    stiffnessBonus: 1.01,
    description: 'Mirror-polished fluted cranks inspired by Japanese keirin track racing.',
  },
];

export interface HandlebarOption {
  id: HandlebarId;
  name: string;
  spec: string;
  format: 'glb' | 'obj';
  gripX: number; // lateral half-width (meters) where hands hold
  gripOffsetY: number; // vertical offset relative to stem center (meters)
  gripOffsetZ: number; // fore/aft offset relative to stem center (-Z forward, meters)
  pitchBias: number; // rider torso lean bias (radians, positive leans lower)
}

export const HANDLEBARS: HandlebarOption[] = [
  {
    id: 'bullhorn-1',
    name: 'Bullhorn 1',
    spec: '380mm · Pursuit Bullhorn (3D GLB)',
    format: 'glb',
    gripX: 0.18,
    gripOffsetY: -0.032,
    gripOffsetZ: -0.152,
    pitchBias: 0.11,
  },
  {
    id: 'dropbar-1',
    name: 'Dropbar 1',
    spec: '400mm · Cosmic Aero Drops (3D OBJ)',
    format: 'obj',
    gripX: 0.182,
    gripOffsetY: -0.068,
    gripOffsetZ: -0.088,
    pitchBias: 0.11,
  },
  {
    id: 'dropbar-2-velobike-skat',
    name: 'Dropbar 2 (VeloBike-Skat)',
    spec: '380mm · VeloBike Skat Drops (3D GLB)',
    format: 'glb',
    gripX: 0.168,
    gripOffsetY: -0.092,
    gripOffsetZ: -0.082,
    pitchBias: 0.14,
  },
  {
    id: 'ttbar-1',
    name: 'TTBar 1',
    spec: '400mm · Aero TT Extensions (3D GLB)',
    format: 'glb',
    gripX: 0.075,
    gripOffsetY: 0.16,
    gripOffsetZ: -0.22,
    pitchBias: 0.18,
  },
];

export interface StemOption {
  id: StemId;
  name: string;
  spec: string;
  format: 'obj';
  description: string;
}

export const STEMS: StemOption[] = [
  {
    id: 'stem-1',
    name: 'Stem 1',
    spec: '115mm · CNC 4-Bolt 3D OBJ',
    format: 'obj',
    description: 'Precision CNC 4-bolt 3D stem with custom color picker finish.',
  },
];

export const COCKPIT_OBJ_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Stealth Black', hex: '#1f2328' },
  { name: 'Carbon Charcoal', hex: '#334155' },
  { name: 'Raw CNC Silver', hex: '#cbd5e1' },
  { name: 'Pearl White', hex: '#f1f5f9' },
  { name: 'Anodized Crimson', hex: '#dc2626' },
  { name: 'Ti-Nitride Gold', hex: '#eab308' },
  { name: 'Electric Cyan', hex: '#06b6d4' },
  { name: 'Oil-Slick Violet', hex: '#8b5cf6' },
];

export const CHAIN_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Chrome Steel', hex: '#d4d4d8' },
  { name: 'Ti-Nitride Gold', hex: '#eab308' },
  { name: 'DLC Stealth Black', hex: '#1f2328' },
  { name: 'Anodized Crimson', hex: '#dc2626' },
  { name: 'Oil-Slick Violet', hex: '#8b5cf6' },
  { name: 'Electric Cyan', hex: '#06b6d4' },
  { name: 'Copper Bronze', hex: '#c26d3a' },
  { name: 'Acid Lime', hex: '#84cc16' },
];

export const JERSEY_DESIGNS: Array<{
  id: JerseyId;
  name: string;
  primary: string;
  secondary: string;
  pattern: string;
}> = [
  { id: 'apex-factory-red', name: 'Apex Factory Red', primary: '#dc143c', secondary: '#ffffff', pattern: 'chest-band' },
  { id: 'mondrian-track', name: 'Mondrian Track Team', primary: '#f8fafc', secondary: '#ef4444', pattern: 'mondrian' },
  { id: 'manila-alleycat-gold', name: 'Manila Messenger Gold', primary: '#18181b', secondary: '#f59e0b', pattern: 'diagonal' },
  { id: 'obsidian-carbon-pro', name: 'Obsidian Pro Carbon', primary: '#14171c', secondary: '#38bdf8', pattern: 'chevron' },
  { id: 'alpine-polka-kom', name: 'Alpine King Dots', primary: '#f8fafc', secondary: '#dc2626', pattern: 'polka' },
  { id: 'sprint-emerald', name: 'Sprint Point Green', primary: '#059669', secondary: '#d9f99d', pattern: 'chest-band' },
  { id: 'sunset-grad-orange', name: 'Tropic Sunset Gradient', primary: '#ea580c', secondary: '#7c2d12', pattern: 'gradient' },
  { id: 'manila-jeepney-pop', name: 'Manila Jeepney Fiesta', primary: '#1d4ed8', secondary: '#facc15', pattern: 'jeepney' },
  { id: 'cyber-cyan-grid', name: 'Night Crit Cyan Grid', primary: '#0f172a', secondary: '#06b6d4', pattern: 'grid' },
  { id: 'keirin-njs-stripe', name: 'Keirin NJS Triple Stripe', primary: '#fef3c7', secondary: '#111827', pattern: 'tricolor' },
  { id: 'pearl-world-champ', name: 'World Champ Rainbow', primary: '#f8fafc', secondary: '#0284c7', pattern: 'rainbow' },
  { id: 'velodrome-checker', name: 'Velodrome Checkerboard', primary: '#18181b', secondary: '#e4e4e7', pattern: 'checker' },
  { id: 'stealth-camo-grey', name: 'Urban Slate Camo', primary: '#27272a', secondary: '#52525b', pattern: 'camo' },
  { id: 'cobalt-race-club', name: 'Cobalt Track Club', primary: '#1e3a8a', secondary: '#f43f5e', pattern: 'diagonal' },
  { id: 'crimson-lightning', name: 'Crimson Bolt Aero', primary: '#7f1d1d', secondary: '#f87171', pattern: 'bolt' },
  { id: 'acid-volt-crit', name: 'Acid Volt Night Crit', primary: '#18181b', secondary: '#a3e635', pattern: 'chevron' },
  { id: 'vintage-wool-navy', name: 'Vintage Wool Navy', primary: '#172554', secondary: '#fef9c3', pattern: 'chest-band' },
  { id: 'sakura-blush-pro', name: 'Blossom Team Aero', primary: '#f472b6', secondary: '#1f2937', pattern: 'gradient' },
  { id: 'emerald-olive-utility', name: 'Tactical Olive Cargo', primary: '#3f4a32', secondary: '#d97706', pattern: 'chest-band' },
  { id: 'tie-dye-street', name: 'Street Fixed Splatter', primary: '#4c1d95', secondary: '#2dd4bf', pattern: 'splatter' },
  { id: 'tartan-messenger', name: 'Alleycat Plaid Tartan', primary: '#991b1b', secondary: '#fbbf24', pattern: 'plaid' },
  { id: 'gold-championship', name: 'Grand Tour Gold', primary: '#eab308', secondary: '#111827', pattern: 'tricolor' },
];

export const HELMET_STYLES: Array<{ id: HelmetStyleId; name: string; spec: string }> = [
  { id: 'aero-road', name: 'Pro Aero Road Shell', spec: 'Low-drag ventilated road helmet' },
  { id: 'vented-race', name: 'Superlight Climber', spec: 'Open-vent alpine sprint shell' },
  { id: 'alleycat-skate', name: 'Alleycat Street Bucket', spec: 'Compact urban courier bowl' },
  { id: 'tt-aero-shell', name: 'Chronos Aero Tail', spec: 'Elongated speed-tuck aero helmet' },
  { id: 'mtb-trail-visor', name: 'XC Peak Visor Shell', spec: 'Crit/trail shell with front peak' },
  { id: 'none', name: 'No Helmet (Hair)', spec: 'Stylized cyclist haircut' },
];

export const SHADES_STYLES: Array<{ id: ShadesStyleId; name: string }> = [
  { id: 'speed-shield', name: 'Pro Shield Mono-Lens' },
  { id: 'razor-blade', name: 'Angular Razor Wrap' },
  { id: 'endurance-wrap', name: 'Half-Rim Crit Wrap' },
  { id: 'aviator-wire', name: 'Street Wire Aviator' },
  { id: 'retro-wayfarer', name: 'Messenger Wayfarer' },
  { id: 'none', name: 'No Shades' },
];

export const HELMET_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Matte Black', hex: '#1c1917' },
  { name: 'Pearl White', hex: '#f8fafc' },
  { name: 'Crimson Red', hex: '#dc2626' },
  { name: 'Hi-Vis Volt', hex: '#a3e635' },
  { name: 'Cobalt Blue', hex: '#2563eb' },
  { name: 'Raw Silver', hex: '#94a3b8' },
];

export const SHADES_TINTS: Array<{ name: string; hex: string }> = [
  { name: 'Iridium Ruby', hex: '#ef4444' },
  { name: 'Deep Smoke', hex: '#111827' },
  { name: 'Sapphire Ice', hex: '#0284c7' },
  { name: 'Gold Mirror', hex: '#eab308' },
  { name: 'Emerald Jade', hex: '#10b981' },
];

export const SKIN_TONES: Array<{ name: string; hex: string }> = [
  { name: 'Moreno Bronze', hex: '#b87a52' },
  { name: 'Warm Sand', hex: '#d9a47c' },
  { name: 'Fair Peach', hex: '#efc7ab' },
  { name: 'Rich Chestnut', hex: '#8b573b' },
  { name: 'Deep Espresso', hex: '#5c3826' },
  { name: 'Sunlit Olive', hex: '#c88d67' },
];

export interface CharacterVariantOption {
  id: CharacterVariantId;
  name: string;
  spec: string;
  description: string;
  modelUrl: string;
  primaryHex: string;
  accentHex: string;
  helmetHex: string;
  featureId: string | null;
}

export const CHARACTER_VARIANTS: readonly CharacterVariantOption[] = [
  {
    id: 'default',
    name: 'Navy Blue and Yellow',
    spec: 'Default Cyclist · Navy Blue & Yellow Kit',
    description: 'Default cyclist rig wearing the navy blue aero helmet, yellow visor accent, and team kit.',
    modelUrl: '/models/cyclist.glb',
    primaryHex: '#bbbdaf',
    accentHex: '#c8c610',
    helmetHex: '#081061',
    featureId: null,
  },
  {
    id: 'cyclist-1',
    name: 'Rose Team Kit',
    spec: 'Variant 1 · Rose-Pink Kit & Obsidian Crimson Helmet',
    description: 'Cyclist variant 1 wearing a muted rose cycling kit, dark obsidian helmet, and crimson visor trim.',
    modelUrl: '/models/cyclist-1.glb',
    primaryHex: '#c796a8',
    accentHex: '#aa0005',
    helmetHex: '#05081a',
    featureId: 'feature:character-cyclist-1',
  },
  {
    id: 'cyclist-2',
    name: 'Slate Pro Kit',
    spec: 'Variant 2 · Slate-Silver Kit & Midnight Cobalt Helmet',
    description: 'Cyclist variant 2 featuring a cool slate-grey kit, midnight shell helmet, and cobalt visor accent.',
    modelUrl: '/models/cyclist-2.glb',
    primaryHex: '#b4bac3',
    accentHex: '#061a57',
    helmetHex: '#070d16',
    featureId: 'feature:character-cyclist-2',
  },
  {
    id: 'cyclist-3',
    name: 'Sakura Pearl Kit',
    spec: 'Variant 3 · Blush Pearl Kit & Navy Burgundy Helmet',
    description: 'Cyclist variant 3 styled with a pale blush-pearl kit, deep navy helmet, and burgundy trim.',
    modelUrl: '/models/cyclist-3.glb',
    primaryHex: '#ddc5ca',
    accentHex: '#7b040e',
    helmetHex: '#030c2b',
    featureId: 'feature:character-cyclist-3',
  },
];

export function normalizeCharacterVariantId(raw: unknown): CharacterVariantId {
  if (raw === 'cyclist-1' || raw === 'cyclist-2' || raw === 'cyclist-3' || raw === 'default') {
    return raw;
  }
  if (typeof raw === 'string' && raw.startsWith('custom:') && raw.length > 7) {
    return raw.slice(0, 128) as CharacterVariantId;
  }
  return 'default';
}

export function getCharacterVariantOption(
  variantId?: CharacterVariantId | null
): CharacterVariantOption {
  const normalized = normalizeCharacterVariantId(variantId);
  return CHARACTER_VARIANTS.find((v) => v.id === normalized) ?? CHARACTER_VARIANTS[0];
}

export function getCharacterVariantFeatureId(variantId: CharacterVariantId): string | null {
  return CHARACTER_VARIANTS.find((v) => v.id === variantId)?.featureId ?? null;
}

export function getCharacterVariantModelUrl(variantId: CharacterVariantId): string {
  return CHARACTER_VARIANTS.find((v) => v.id === variantId)?.modelUrl ?? '/models/cyclist.glb';
}

export const PEDAL_STYLES: Array<{
  id: PedalStyleId;
  name: string;
  spec: string;
}> = [
  { id: 'velcro-straps', name: 'Bandana Velcro Straps', spec: 'Wide Freestyle Platform · Reaper Patch' },
  { id: 'toe-cages', name: 'Double-Strap Toe Cages', spec: 'Alloy Clip · Twin Retention Straps' },
  { id: 'platform-clean', name: 'Clean Track Pedals', spec: 'Minimalist Platform' },
];

export const TIRE_STYLES: Array<{
  id: TireStyleId;
  name: string;
}> = [
  { id: 'stealth-black', name: 'Stealth Black Slick' },
  { id: 'tan-wall', name: 'Corsa Tan-Wall' },
  { id: 'accent-stripe', name: 'Accent Pin-Stripe' },
  { id: 'white-wall', name: 'Classic Whitewall' },
  { id: 'red-line', name: 'Crimson Speed-Stripe' },
];

export const GEAR_RATIOS: GearRatioOption[] = [
  { id: '48x16', label: '48 / 16 (3.00)', chainringTeeth: 48, cogTeeth: 16 },
  { id: '49x15', label: '49 / 15 (3.27)', chainringTeeth: 49, cogTeeth: 15 },
  { id: '51x15', label: '51 / 15 (3.40)', chainringTeeth: 51, cogTeeth: 15 },
  { id: '53x14', label: '53 / 14 (3.79)', chainringTeeth: 53, cogTeeth: 14 },
  { id: '55x13', label: '55 / 13 (4.23)', chainringTeeth: 55, cogTeeth: 13 },
];

export const FRAME_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Manila Red-Orange', hex: '#e6391f' },
  { name: 'Crimson Metallic', hex: '#dc143c' },
  { name: 'Obsidian Carbon', hex: '#1c1917' },
  { name: 'Alpine Cobalt', hex: '#2563eb' },
  { name: 'Raw Titanium', hex: '#94a3b8' },
  { name: 'Acid Chartreuse', hex: '#84cc16' },
  { name: 'Pearl Ivory', hex: '#f5f5f4' },
  { name: 'Deep Emerald', hex: '#059669' },
];

export const TSUNAMI_COLORWAYS: Array<{
  id: TsunamiColorwayId;
  nodeName: string;
  name: string;
  hex: string;
}> = [
  { id: 'red', nodeName: 'RED', name: 'Crimson Red', hex: '#dc2626' },
  { id: 'purple', nodeName: 'PURPLE', name: 'Deep Purple', hex: '#7c3aed' },
  { id: 'white', nodeName: 'WHITE', name: 'Pearl White', hex: '#f5f5f4' },
  { id: 'rose-pink', nodeName: 'ROSE PINK', name: 'Rose Pink', hex: '#f472b6' },
  { id: 'black', nodeName: 'BLACK', name: 'Stealth Black', hex: '#18181b' },
];

export const ACCENT_PALETTE: Array<{ name: string; hex: string }> = [
  { name: 'Amber Gold', hex: '#f59e0b' },
  { name: 'Crimson', hex: '#ef4444' },
  { name: 'Electric Cyan', hex: '#06b6d4' },
  { name: 'Anodized Silver', hex: '#e7e5e4' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Violet Anodized', hex: '#8b5cf6' },
];

export const ALL_MTB_FRAMESETS: Array<{
  id: MtbFramesetId;
  name: string;
  material: string;
  weightKg: number;
  aeroBonus: number;
  factoryHex: string;
  description: string;
}> = [
  {
    id: 'elves-nandor',
    name: 'ELVES Nandor 27.5 Carbon',
    material: '3D Toray Carbon · Factory Livery',
    weightKg: 7.2,
    aeroBonus: 1.08,
    factoryHex: '#e6e8ec',
    description: '3D ELVES Nandor monocoque carbon hardtail crit frameset with arched top tube, molded seat-cluster aero web, and factory Nandor livery.',
  },
  {
    id: 'mountainpeak-everest',
    name: 'Mountainpeak Everest',
    material: 'Hydroformed 6061 XC · Gunmetal Matte',
    weightKg: 7.6,
    aeroBonus: 1.07,
    factoryHex: '#343944',
    description: 'Straight-top-tube hydroformed XC hardtail with flared headtube-to-downtube gusset box, dropped seatstays, and matte charcoal-titanium fade.',
  },
  {
    id: 'tanke-tk5',
    name: 'Tanke TK5',
    material: 'Sloping Crit Alloy · Black-to-Crimson',
    weightKg: 7.5,
    aeroBonus: 1.09,
    factoryHex: '#dc1c1c',
    description: 'Ultra-sloping Tanke TK5 dirt/crit hardtail featuring a signature open slotted headtube gusset web and gloss black-to-crimson fade.',
  },
];

export const MTB_FRAMESETS: Array<{
  id: MtbFramesetId;
  name: string;
  material: string;
  weightKg: number;
  aeroBonus: number;
  factoryHex: string;
  description: string;
}> = ALL_MTB_FRAMESETS.filter((f) => f.id === 'elves-nandor');

export const MTB_FORKS: Array<{
  id: MtbForkId;
  name: string;
  spec: string;
  description: string;
}> = [
  {
    id: 'enchanted-gravel-27',
    name: 'Enchanted Gravel 27',
    spec: '3D Carbon · Gloss Black · Thru-Axle',
    description: '3D sculpted gloss black Enchanted Gravel 27 rigid carbon fork tuned for fast urban crit lines.',
  },
  {
    id: 'hassns-rigid-fork',
    name: 'Hassns Rigid Fork',
    spec: '3D Rigid Alloy · Textured Finish · Disc',
    description: '3D Hassns rigid MTB fork with sculpted shoulder blades, post-mount tabs, and textured matte-alloy finish.',
  },
  {
    id: 'kocevlo-gravel-fork',
    name: 'Kocevlo Gravel Fork',
    spec: '3D Matte Carbon · Thru-Axle Lever · Gravel',
    description: '3D matte carbon Kocevlo wide-clearance rigid fork with tapered crown, aero blades, and left-side thru-axle lever.',
  },
];

export const MTB_CRANKSETS: Array<{
  id: MtbCranksetId;
  name: string;
  spec: string;
  stiffnessBonus: number;
  description: string;
}> = [
  {
    id: 'mtb-ixf',
    name: 'iXF Jiankun 1x',
    spec: '1x Hollowtech · 4-Arm Silver Tabs',
    stiffnessBonus: 1.05,
    description: 'Matte black forged arms with CNC machined spider tabs, iXF/Jiankun decals, and 1x narrow-wide ring.',
  },
  {
    id: 'mtb-sram-sx',
    name: 'SRAM SX Eagle 1x',
    spec: '1x Direct-Mount · Striped SX Graphic',
    stiffnessBonus: 1.07,
    description: 'Forged black SRAM arms featuring halftone diagonal SX livery and stiff direct-mount 1x ring.',
  },
  {
    id: 'mtb-shimano-deore',
    name: 'SHIMANO Deore 1x',
    spec: '1x Asymmetric 4-Arm · Satin Black',
    stiffnessBonus: 1.08,
    description: 'Sculpted Shimano Deore arms with asymmetric cutaway 1x chainring for crisp sprint engagement.',
  },
  {
    id: 'mtb-shimano-cues',
    name: 'SHIMANO CUES 1x',
    spec: '1x Gunmetal 4-Arm · Slotted Ring',
    stiffnessBonus: 1.06,
    description: 'Anodized gunmetal-grey CUES spider and sculpted arm matched with a slotted 1x chainring.',
  },
  {
    id: 'mtb-shimano-slx',
    name: 'SHIMANO SLX + PAPS 1x',
    spec: '1x Hollowtech II · CNC 5-Spoke Ring',
    stiffnessBonus: 1.11,
    description: 'Two-tone charcoal/silver SLX crank arms paired with a skeletonized PAPS PRO 5-spoke CNC 1x ring.',
  },
];

export const MTB_HANDLEBARS: Array<{
  id: MtbHandlebarId;
  name: string;
  spec: string;
}> = [
  { id: 'mtb-flat-straight', name: 'Carbon Straight Flatbar', spec: '720mm · 0° Straight · Lock-On Grips' },
  { id: 'mtb-sweepback', name: '12° Sweep-Back Crit Bar', spec: '700mm · 12° Backsweep · Ergonomic' },
  { id: 'mtb-riser-low', name: '25mm Low-Rise Alloy Bar', spec: '720mm · 25mm Rise · Crit Stance' },
  { id: 'mtb-riser-high', name: '40mm High-Rise Street Bar', spec: '740mm · 40mm Rise · Upright Control' },
  { id: 'mtb-integrated-cockpit', name: 'Slammed -17° Integrated Carbon', spec: 'One-Piece Stem+Flatbar · Aero Crit' },
];

export const MTB_CHAINRING_TEETH = [32, 34, 36, 38, 40, 42] as const;
export const MTB_CASSETTE_TEETH = [32, 28, 24, 21, 18, 16, 14, 12, 11] as const;
export const MTB_DEFAULT_COG_INDEX = 4; // 18T middle gear (Gear 5 of 9)
export const MTB_RIM_WIDTH_METERS = 0.025; // Strictly 25mm internal/external MTB rim width

export const MTB_WHEEL_SIZES: Array<{
  id: MtbWheelSizeId;
  name: string;
  spec: string;
  outerRadiusMeters: number;
  rimOuterRadius: number;
  rimWidthMeters: number;
}> = [
  {
    id: '26er',
    name: '26er (559)',
    spec: '25mm Rim · Nimble Urban Crit',
    outerRadiusMeters: 0.33,
    rimOuterRadius: 0.285,
    rimWidthMeters: MTB_RIM_WIDTH_METERS,
  },
  {
    id: '27.5er',
    name: '27.5er (584)',
    spec: '25mm Rim · Balanced Trail/Crit',
    outerRadiusMeters: 0.348,
    rimOuterRadius: 0.303,
    rimWidthMeters: MTB_RIM_WIDTH_METERS,
  },
  {
    id: '29er',
    name: '29er (622)',
    spec: '25mm Rim · Fast Rollout Crit',
    outerRadiusMeters: 0.368,
    rimOuterRadius: 0.323,
    rimWidthMeters: MTB_RIM_WIDTH_METERS,
  },
];

export const MTB_WHEELSETS: Array<{
  id: MtbWheelsetId;
  name: string;
  spec: string;
  rollBonus: number;
}> = [
  { id: 'mtb-ffwd-carbon', name: 'FFWD Carbon 32H', spec: '25mm Carbon · 6-Bolt Disc', rollBonus: 1.09 },
  { id: 'mtb-dt-alloy', name: 'DT Swiss XR 32H', spec: '25mm Alloy · Ratchet Disc', rollBonus: 1.07 },
  { id: 'mtb-koozer-stealth', name: 'Koozer XM490 Stealth', spec: '25mm Matte · 72-Click Hub', rollBonus: 1.06 },
  { id: 'mtb-mavic-race', name: 'MAVIC Crossmax Race', spec: '25mm Machined · Straight-Pull', rollBonus: 1.08 },
];

export const DEFAULT_FITMENT: FitmentConfig = {
  frameX: 0,
  frameY: 0,
  frameZ: 0,
  frontWheelX: 0,
  frontWheelY: 0,
  frontWheelZ: 0,
  rearWheelX: 0,
  rearWheelY: 0,
  rearWheelZ: 0,
  crankX: 0,
  crankY: 0,
  crankZ: 0,
  saddleX: 0,
  saddleY: 0,
  saddleZ: 0,
  seatpostBaseX: 0,
  seatpostBaseY: 0,
  seatpostBaseZ: 0,
  stemX: 0,
  stemY: 0,
  stemZ: 0,
  stemRotX: 0,
  stemRotY: 0,
  stemRotZ: 0,
  stemScaleX: 1,
  stemScaleY: 1,
  stemScaleZ: 1,
  forkX: 0,
  forkY: 0,
  forkZ: 0,
  forkRotX: 0,
  forkRotY: 0,
  forkRotZ: 0,
  forkScaleX: 1,
  forkScaleY: 1,
  forkScaleZ: 1,
  forkPivotX: 0,
  forkPivotY: 0,
  forkPivotZ: 0,
  forkPivotRotX: 0,
  forkPivotRotY: 0,
  forkPivotRotZ: 0,
  handlebarX: 0,
  handlebarY: 0,
  handlebarZ: 0,
  handlebarRotX: 0,
  handlebarRotY: 0,
  handlebarRotZ: 0,
  standPitch: 0,
  groundOffset: 0,
  leftBrakeLeverX: 0,
  leftBrakeLeverY: 0,
  leftBrakeLeverZ: 0,
  leftBrakeLeverRotX: 0,
  leftBrakeLeverRotY: 0,
  leftBrakeLeverRotZ: 0,
  rightBrakeLeverX: 0,
  rightBrakeLeverY: 0,
  rightBrakeLeverZ: 0,
  rightBrakeLeverRotX: 0,
  rightBrakeLeverRotY: 0,
  rightBrakeLeverRotZ: 0,
  shifterX: 0,
  shifterY: 0,
  shifterZ: 0,
  shifterRotX: 0,
  shifterRotY: 0,
  shifterRotZ: 0,
  frontCableStartX: 0,
  frontCableStartY: 0,
  frontCableStartZ: 0,
  frontCableStartRotX: 0,
  frontCableStartRotY: 0,
  frontCableStartRotZ: 0,
  frontCableEndX: 0,
  frontCableEndY: 0,
  frontCableEndZ: 0,
  frontCableEndRotX: 0,
  frontCableEndRotY: 0,
  frontCableEndRotZ: 0,
  rearBrakeHeadStartX: 0,
  rearBrakeHeadStartY: 0,
  rearBrakeHeadStartZ: 0,
  rearBrakeHeadStartRotX: 0,
  rearBrakeHeadStartRotY: 0,
  rearBrakeHeadStartRotZ: 0,
  rearBrakeHeadEndX: 0,
  rearBrakeHeadEndY: 0,
  rearBrakeHeadEndZ: 0,
  rearBrakeHeadEndRotX: 0,
  rearBrakeHeadEndRotY: 0,
  rearBrakeHeadEndRotZ: 0,
  rearBrakeTailStartX: 0,
  rearBrakeTailStartY: 0,
  rearBrakeTailStartZ: 0,
  rearBrakeTailStartRotX: 0,
  rearBrakeTailStartRotY: 0,
  rearBrakeTailStartRotZ: 0,
  rearBrakeTailEndX: 0,
  rearBrakeTailEndY: 0,
  rearBrakeTailEndZ: 0,
  rearBrakeTailEndRotX: 0,
  rearBrakeTailEndRotY: 0,
  rearBrakeTailEndRotZ: 0,
  shiftHeadStartX: 0,
  shiftHeadStartY: 0,
  shiftHeadStartZ: 0,
  shiftHeadStartRotX: 0,
  shiftHeadStartRotY: 0,
  shiftHeadStartRotZ: 0,
  shiftHeadEndX: 0,
  shiftHeadEndY: 0,
  shiftHeadEndZ: 0,
  shiftHeadEndRotX: 0,
  shiftHeadEndRotY: 0,
  shiftHeadEndRotZ: 0,
  shiftTailStartX: 0,
  shiftTailStartY: 0,
  shiftTailStartZ: 0,
  shiftTailStartRotX: 0,
  shiftTailStartRotY: 0,
  shiftTailStartRotZ: 0,
  shiftTailEndX: 0,
  shiftTailEndY: 0,
  shiftTailEndZ: 0,
  shiftTailEndRotX: 0,
  shiftTailEndRotY: 0,
  shiftTailEndRotZ: 0,
};

export const DEFAULT_RIDER_CUSTOMIZATION: RiderCustomization = {
  characterVariant: 'default',
  jerseyId: 'apex-factory-red',
  helmetId: 'aero-road',
  helmetColor: '#f8fafc',
  shadesId: 'speed-shield',
  shadesTint: '#ef4444',
  skinTone: '#b87a52',
};

export const DEFAULT_TSUNAMI_FITMENT: FitmentConfig = {
  ...DEFAULT_FITMENT,
  rearWheelY: 0.038,
  saddleY: 0.176,
  saddleZ: 0.037,
  seatpostBaseY: 0.017,
  seatpostBaseZ: -0.003,
  stemY: -0.032,
  leftBrakeLeverZ: 0.007,
  rightBrakeLeverZ: 0.007,
  shifterY: -0.002,
};

export const DEFAULT_ELVES_NANDOR_FITMENT: FitmentConfig = {
  ...DEFAULT_FITMENT,
  frontWheelY: 0.139,
  frontWheelZ: 0.065,
  rearWheelY: 0.038,
  stemY: -0.025,
  stemZ: -0.028,
  stemScaleX: 1.5,
  stemScaleY: 1.5,
  stemScaleZ: 1.5,
  forkY: -0.076,
  forkZ: -0.036,
  forkScaleX: 0.9,
  forkScaleY: 0.642,
  forkScaleZ: 0.656,
  leftBrakeLeverZ: 0.007,
  rightBrakeLeverZ: 0.007,
  shifterY: -0.002,
};

export const DEFAULT_MTB_HUB_CONFIG: MtbHubConfig = {
  mode: 'stock',
  customSoundId: null,
  customSoundName: '',
  durationSec: 0,
  gain: 1.0,
  referenceSpeedKmh: 25,
};

export const DEFAULT_FIXIE_STOCK_CONFIG: BikeConfig = {
  category: 'fixie',
  frameset: 'tsunami-snm100',
  customFrameId: null,
  customHandlebarId: 'custom-bar-1796043661452-946',
  fixieFork: 'stock',
  wheelset: 'trispoke-disc',
  crankset: 'cybrei-carbon',
  handlebar: 'custom',
  handlebarColor: '#1f2328',
  stem: 'stem-1',
  stemColor: '#1f2328',
  pedalStyle: 'platform-clean',
  tireStyle: 'stealth-black',
  rearTailLight: true,
  discImageUrl: '',
  frameColor: '#dc2626',
  tsunamiColorway: 'red',
  accentColor: '#e7e5e4',
  chainColor: '#d4d4d8',
  chainStyle: 'standard',
  gearRatioId: '49x15',
  customPartIds: {},
  extraCustomParts: [],
  mtbFrameset: 'elves-nandor',
  mtbFork: 'kocevlo-gravel-fork',
  mtbCrankset: 'mtb-sram-sx',
  mtbHandlebar: 'custom',
  mtbWheelSize: '29er',
  mtbWheelset: 'mtb-ffwd-carbon',
  mtbChainringTeeth: 42,
  mtbCustomPaint: false,
  mtbHub: { ...DEFAULT_MTB_HUB_CONFIG },
  chainSlack: 0,
  maxSteerAngleDeg: 45,
  fitment: { ...DEFAULT_TSUNAMI_FITMENT },
  rider: { ...DEFAULT_RIDER_CUSTOMIZATION },
};

export const DEFAULT_MTB_STOCK_CONFIG: BikeConfig = {
  category: 'mtb',
  frameset: 'tsunami-snm100',
  customFrameId: null,
  customHandlebarId: 'custom-bar-1796041727734-829',
  fixieFork: 'stock',
  wheelset: 'trispoke-disc',
  crankset: 'cnc-5arm',
  handlebar: 'dropbar-2-velobike-skat',
  handlebarColor: '#1f2328',
  stem: 'stem-1',
  stemColor: '#1f2328',
  pedalStyle: 'platform-clean',
  tireStyle: 'stealth-black',
  rearTailLight: true,
  discImageUrl: '',
  frameColor: '#e6391f',
  tsunamiColorway: 'red',
  accentColor: '#ef4444',
  chainColor: '#d4d4d8',
  chainStyle: 'standard',
  gearRatioId: '49x15',
  customPartIds: {},
  extraCustomParts: [],
  mtbFrameset: 'elves-nandor',
  mtbFork: 'kocevlo-gravel-fork',
  mtbCrankset: 'mtb-sram-sx',
  mtbHandlebar: 'custom',
  mtbWheelSize: '29er',
  mtbWheelset: 'mtb-ffwd-carbon',
  mtbChainringTeeth: 42,
  mtbCustomPaint: false,
  mtbHub: { ...DEFAULT_MTB_HUB_CONFIG },
  chainSlack: 0,
  maxSteerAngleDeg: 45,
  fitment: { ...DEFAULT_ELVES_NANDOR_FITMENT },
  rider: { ...DEFAULT_RIDER_CUSTOMIZATION },
};

export const DEFAULT_BIKE_CONFIG: BikeConfig = {
  ...DEFAULT_FIXIE_STOCK_CONFIG,
  customPartIds: {},
  extraCustomParts: [],
  mtbHub: { ...DEFAULT_MTB_HUB_CONFIG },
  fitment: { ...DEFAULT_FIXIE_STOCK_CONFIG.fitment },
  rider: { ...DEFAULT_FIXIE_STOCK_CONFIG.rider },
};

export const DEFAULT_SETTINGS: GameSettings = {
  mapId: 'mountain',
  fpsTarget: 120,
  timeMinutes: 840, // 2:00 PM clear daylight by default
  weather: 'clear',
  mobileFullscreenLandscape: true,
  quality: 'balanced',
  controlScheme: 'auto',
  cameraPreset: 'chase',
  cameraFov: 62,
  firstPersonFov: 82,
  chestMountFov: 92,
  cameraDistance: 3.25,
  cameraHeight: 1.48,
  freecamSpeed: 1,
  speedUnit: 'kmh',
  soundEnabled: true,
  touchSensitivity: 1.0,
  occlusionCulling: true,
  renderDistance: 350,
  lcg3LodMode: 'balanced',
  lcg3LodDistance: 140,
  multiplayerPlayerLod: 'moderate',
  multiplayerLodDistanceM: 42,
  shadowsEnabled: false,
  shadowQuality: 'medium',
  shadowDistance: 40,
  cityGraphicsEnabled: false,
  bloomEnabled: true,
  bloomStrength: 0.35,
  sunraysEnabled: true,
  dofEnabled: true,
  reflectionsEnabled: true,
  cloudsEnabled: true,
  anisotropyLevel: 4,
  renderScale: 1.0,
  particlesQuality: 'high',
  infiniteStamina: false,
  disableTraffic: false,
  wallpaperId: 'art-1',
};
