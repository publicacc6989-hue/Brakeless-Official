import { canonicalizeBetaCodeKey } from './accountTypes.ts';
import { normalizeMapStudioScene } from './mapStudioMath.ts';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes.ts';
import {
  ACCENT_PALETTE,
  ALL_MTB_FRAMESETS,
  type BikeCategory,
  type BikeConfig,
  CHAIN_PALETTE,
  COCKPIT_OBJ_PALETTE,
  CRANKSETS,
  DEFAULT_ELVES_NANDOR_FITMENT,
  DEFAULT_FITMENT,
  DEFAULT_TSUNAMI_FITMENT,
  FRAME_PALETTE,
  FRAMESETS,
  type FitmentConfig,
  GEAR_RATIOS,
  HANDLEBARS,
  MAPS,
  type MapId,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_HANDLEBARS,
  MTB_WHEELSETS,
  MTB_WHEEL_SIZES,
  PEDAL_STYLES,
  STEMS,
  TIRE_STYLES,
  TSUNAMI_COLORWAYS,
  WHEELSETS,
} from './types.ts';
import {
  DEV_ACCOUNT_CODE,
  DEV_ACCOUNT_USERNAME,
  type DevAudienceAvailability,
  type DevArtworkSpec,
  type DevAutoRigCharacterSpec,
  type DevAvailabilityItem,
  type DevBikeTuneSpec,
  type DevCameraPoseConfig,
  type DevCameraPresetTarget,
  type DevCameraRigConfig,
  type DevCharacterJointKey,
  type DevCharacterRigConfig,
  type DevCharacterStopOffsets,
  type DevClothingAttachment,
  type DevClothingSlot,
  type DevCompatibilityCategoryKey,
  type DevCompatibilityMap,
  type DevCustomBikeSpec,
  type DevCustomPartCategory,
  type DevCustomPartSpec,
  type DevCustomWheelsetSpec,
  type DevFingerBoneName,
  type DevFingerRigSpec,
  type DevHdriFogMode,
  type DevHdriFormat,
  type DevImportedPartSlot,
  type DevImportedPartSpec,
  type DevMapEarningRule,
  type DevMapEarningsMap,
  type DevMapHdriSpec,
  type DevMaterialTextureOverride,
  type DevOppositeSideMode,
  type DevPublicState,
  type DevSprintRigConfig,
  type DevSprintRigPointId,
  type DevSprintRigPoints,
  type DevStudioState,
  type DevTransform3D,
  type DevTypographyConfig,
  type DevVersionRelease,
  type DevVersionState,
} from './devStudioTypes.ts';

export function normalizeAudienceAvailability(
  raw: unknown,
  fallbackBool = true
): DevAudienceAvailability {
  if (typeof raw === 'boolean') {
    return { dev: raw, players: raw };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const dev = obj.dev !== undefined ? Boolean(obj.dev) : fallbackBool;
    const players = obj.players !== undefined ? Boolean(obj.players) : fallbackBool;
    return { dev, players };
  }
  return { dev: fallbackBool, players: fallbackBool };
}

export function isDeveloperAccount(
  account?: { username?: string | null; betaCode?: string | null } | null
): boolean {
  if (!account) return false;
  const username = typeof account.username === 'string' ? account.username.trim().toLowerCase() : '';
  const codeKey = canonicalizeBetaCodeKey(account.betaCode ?? '');
  return (
    username === DEV_ACCOUNT_USERNAME.toLowerCase() &&
    codeKey === DEV_ACCOUNT_CODE
  );
}

export function verifyDevSecondCode(rawCode: unknown, expectedCode?: unknown): boolean {
  if (typeof rawCode !== 'string' || typeof expectedCode !== 'string') return false;
  const candidate = rawCode.trim();
  const expected = expectedCode.trim();
  if (!candidate || !expected) return false;
  return candidate === expected;
}

export function createIdentityDevTransform(): DevTransform3D {
  return {
    pos: [0, 0, 0],
    rot: [0, 0, 0],
    scale: [1, 1, 1],
  };
}

export function normalizeDevTransform(raw?: Partial<DevTransform3D> | null): DevTransform3D {
  const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(4))));
  };
  const pos: [number, number, number] = [
    clampNum(raw?.pos?.[0], -2, 2, 0),
    clampNum(raw?.pos?.[1], -2, 2, 0),
    clampNum(raw?.pos?.[2], -2, 2, 0),
  ];
  const rot: [number, number, number] = [
    clampNum(raw?.rot?.[0], -180, 180, 0),
    clampNum(raw?.rot?.[1], -180, 180, 0),
    clampNum(raw?.rot?.[2], -180, 180, 0),
  ];
  const scale: [number, number, number] = [
    clampNum(raw?.scale?.[0], 0.05, 5, 1),
    clampNum(raw?.scale?.[1], 0.05, 5, 1),
    clampNum(raw?.scale?.[2], 0.05, 5, 1),
  ];
  return { pos, rot, scale };
}

export function parseSemverTuple(rawVersion: string): { major: number; minor: number; patch: number } {
  const cleaned = String(rawVersion || '')
    .trim()
    .replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return { major: 1, minor: 0, patch: 0 };
  return {
    major: Math.max(0, Number.parseInt(match[1], 10) || 1),
    minor: Math.max(0, Number.parseInt(match[2], 10) || 0),
    patch: Math.max(0, Number.parseInt(match[3], 10) || 0),
  };
}

/**
 * Bumps version according to BRAKELESS Studio rules:
 * - 'major': increments middle digit (1.0.0 -> 1.1.0), resets patch to 0
 * - 'minor': QoL / non-major patch bump (1.0.0 -> 1.0.1)
 */
export function bumpSemverVersion(currentVersion: string, bumpType: 'major' | 'minor'): string {
  const parsed = parseSemverTuple(currentVersion);
  if (bumpType === 'major') {
    return `${parsed.major}.${parsed.minor + 1}.0`;
  }
  return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;
}

export function formatVersionBadge(version: string): string {
  const parsed = parseSemverTuple(version);
  return `V${parsed.major}.${parsed.minor}.${parsed.patch}`;
}

export const CODED_FEATURE_CATALOG: Array<{
  id: string;
  name: string;
  subtitle: string;
  category: 'fixie' | 'mtb' | 'all';
}> = [
  {
    id: 'feature:frame-builder',
    name: '3D Frame Builder Studio',
    subtitle: 'Custom 3D tubes, primitives & gizmo fitment studio',
    category: 'all',
  },
  {
    id: 'feature:handlebar-maker',
    name: '3D Handlebar Maker',
    subtitle: 'Custom cockpit sweeps, drops & tape finishes',
    category: 'all',
  },
  {
    id: 'feature:montage-studio',
    name: 'Freecam Montage & MP4 Studio',
    subtitle: 'Keyframe camera animator, photo capture & MP4 export',
    category: 'all',
  },
  {
    id: 'feature:custom-hub-sound',
    name: 'Custom Freehub Audio Studio',
    subtitle: 'Upload & calibrate custom MP3/WAV/OGG freehub buzz',
    category: 'mtb',
  },
  {
    id: 'feature:disc-wheel-artwork',
    name: 'Disc Wheel Artwork URL',
    subtitle: 'Custom 1:1 graphic decals on carbon disc wheels',
    category: 'fixie',
  },
  {
    id: 'feature:multiplayer',
    name: 'Multiplayer (NYC Free Roam)',
    subtitle: 'Live WebSocket NYC rooms, remote riders & in-room chat',
    category: 'all',
  },
  {
    id: 'feature:character-cyclist-1',
    name: 'Character: Rose Team Kit',
    subtitle: 'Cyclist Variant 1 GLB · Rose-pink kit & crimson visor helmet',
    category: 'all',
  },
  {
    id: 'feature:character-cyclist-2',
    name: 'Character: Slate Pro Kit',
    subtitle: 'Cyclist Variant 2 GLB · Slate-silver kit & midnight cobalt helmet',
    category: 'all',
  },
  {
    id: 'feature:character-cyclist-3',
    name: 'Character: Sakura Pearl Kit',
    subtitle: 'Cyclist Variant 3 GLB · Blush pearl kit & navy burgundy helmet',
    category: 'all',
  },
  {
    id: 'feature:map-mountain',
    name: 'Map: Alpine Pass',
    subtitle: 'High-speed mountain downhill switchbacks',
    category: 'all',
  },
  {
    id: 'feature:map-swiss-alps',
    name: 'Map: Swiss Alps',
    subtitle: 'Full PBR Alpine massif, volumetric clouds & LOD pine forests',
    category: 'all',
  },
  {
    id: 'feature:map-alleycat',
    name: 'Map: Manila Alleycat',
    subtitle: '6-lane urban highway gridlock & lane filtering',
    category: 'all',
  },
  {
    id: 'feature:map-philippines',
    name: 'Map: Philippines Free Roam',
    subtitle: '6-lane highway into rolling mountain sweepers',
    category: 'all',
  },
  {
    id: 'feature:map-philippines-race',
    name: 'Map: Criterium Race',
    subtitle: '3.6km peloton crit against 10 MTB rivals',
    category: 'mtb',
  },
  {
    id: 'feature:map-drag-sprint',
    name: 'Map: 200m Drag Sprint',
    subtitle: 'Live WebSocket & Bot 200m seaside drag duel',
    category: 'fixie',
  },
  {
    id: 'feature:map-lcg3',
    name: 'Map: LCG3 Mega World',
    subtitle: 'Massive streamed 3D GLB open world',
    category: 'all',
  },
  {
    id: 'feature:map-city',
    name: 'Map: New York City',
    subtitle: 'Optimized streamed 3D GLB city (unlit)',
    category: 'all',
  },
  {
    id: 'feature:category-fixie',
    name: 'Bike Category: Fixies',
    subtitle: 'Show Fixed-Gear category & fixie bikes in Customizer',
    category: 'fixie',
  },
  {
    id: 'feature:category-mtb',
    name: 'Bike Category: MTBs',
    subtitle: 'Show Mountain Bike category & MTBs in Customizer',
    category: 'mtb',
  },
  {
    id: 'feature:customizer-tab-frameset',
    name: 'Customizer Tab: Frames',
    subtitle: 'Show Frames tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-wheels',
    name: 'Customizer Tab: Wheels',
    subtitle: 'Show Wheelsets & Tires tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-hub',
    name: 'Customizer Tab: Freehub',
    subtitle: 'Show MTB Freehub Audio tab inside Bike Customizer',
    category: 'mtb',
  },
  {
    id: 'feature:customizer-tab-crankset',
    name: 'Customizer Tab: Crankset',
    subtitle: 'Show Crankset & Drivetrain tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-cockpit',
    name: 'Customizer Tab: Cockpit / Bars',
    subtitle: 'Show Handlebars & Cockpit tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-stem',
    name: 'Customizer Tab: Stem & Steer',
    subtitle: 'Show Stem & Steering Angle tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-parts',
    name: 'Customizer Tab: 3D Parts',
    subtitle: 'Show Custom 3D Parts & Forks tab inside Bike Customizer',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-paint',
    name: 'Customizer Tab: Paint & Gear',
    subtitle: 'Show Frame Colors, Accents & Gear Ratio tab',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-character',
    name: 'Customizer Tab: Character',
    subtitle: 'Show Rider Kit, Helmet & Custom Character tab',
    category: 'all',
  },
  {
    id: 'feature:customizer-tab-saved',
    name: 'Customizer Tab: Saved Builds',
    subtitle: 'Show Saved Garage Builds tab inside Bike Customizer',
    category: 'all',
  },
];

export interface InGameStockBikeSeed {
  id: string;
  chassis: BikeCategory;
  name: string;
  description: string;
  factoryHex: string;
  defaultAvailable: boolean;
}

export function getInGameStockBikeSeeds(): InGameStockBikeSeed[] {
  const seeds: InGameStockBikeSeed[] = [];
  for (const fs of FRAMESETS) {
    seeds.push({
      id: fs.id,
      chassis: 'fixie',
      name: fs.name,
      description: fs.material,
      factoryHex: fs.factoryHex,
      defaultAvailable: true,
    });
  }
  for (const fs of ALL_MTB_FRAMESETS) {
    seeds.push({
      id: fs.id,
      chassis: 'mtb',
      name: fs.name,
      description: fs.material,
      factoryHex: fs.factoryHex,
      defaultAvailable: fs.id === 'elves-nandor',
    });
  }
  return seeds;
}

export const MAX_CATALOG_PRICE = 999_999_999;

export function normalizeCatalogPrice(raw: unknown, fallback = 0): number {
  if (raw === undefined || raw === null || raw === '') return Math.max(0, Math.min(MAX_CATALOG_PRICE, Math.round(fallback)));
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return Math.max(0, Math.min(MAX_CATALOG_PRICE, Math.round(fallback)));
  }
  return Math.max(0, Math.min(MAX_CATALOG_PRICE, Math.round(n)));
}

export function formatCatalogPrice(price: number): string {
  const clean = normalizeCatalogPrice(price, 0);
  if (clean <= 0) return 'FREE';
  return `₱${clean.toLocaleString('en-US')}`;
}

export const DEFAULT_CATALOG_PRICES: Record<string, number> = {
  // Stock Bikes (starter Tsunami & ELVES Nandor stay FREE)
  'bike:tsunami-snm100': 0,
  'bike:elves-nandor': 0,
  'bike:mountainpeak-everest': 3200,
  'bike:tanke-tk5': 4500,
  // Fixie Wheelsets
  'part:wheelset:trispoke-disc': 0,
  'part:wheelset:classic-alloy-28h': 450,
  'part:wheelset:machined-42mm': 750,
  'part:wheelset:six-spoke-mag': 1100,
  'part:wheelset:deep-carbon-88': 1500,
  'part:wheelset:five-spoke-88': 1850,
  'part:wheelset:four-spoke-track': 2200,
  'part:wheelset:dual-disc': 2800,
  // MTB Wheelsets
  'part:mtb-wheelset:mtb-ffwd-carbon': 0,
  'part:mtb-wheelset:mtb-dt-alloy': 650,
  'part:mtb-wheelset:mtb-koozer-stealth': 950,
  'part:mtb-wheelset:mtb-mavic-race': 1400,
  // Fixie Cranksets
  'part:crankset:cybrei-carbon': 0,
  'part:crankset:classic-fluted': 350,
  'part:crankset:cnc-5arm': 550,
  'part:crankset:direct-4arm': 750,
  'part:crankset:omnim-hollow': 950,
  'part:crankset:aero-disc': 1150,
  'part:crankset:skeace-powerpoint': 1450,
  'part:crankset:weapon-musashi': 1800,
  // MTB Cranksets
  'part:mtb-crankset:mtb-sram-sx': 0,
  'part:mtb-crankset:mtb-ixf': 450,
  'part:mtb-crankset:mtb-shimano-cues': 650,
  'part:mtb-crankset:mtb-shimano-deore': 950,
  'part:mtb-crankset:mtb-shimano-slx': 1400,
  // Fixie & MTB Pedals (default Free so starter builds stay unchanged; Dev can price any pedal)
  'part:pedal:platform-clean': 0,
  'part:pedal:velcro-straps': 0,
  'part:pedal:toe-cages': 0,
  // Fixie Stock Fork
  'part:fixie-fork:stock': 0,
  // MTB Forks
  'part:mtb-fork:kocevlo-gravel-fork': 0,
  'part:mtb-fork:hassns-rigid-fork': 650,
  'part:mtb-fork:enchanted-gravel-27': 1200,
  // Fixie Handlebars
  'part:handlebar:dropbar-2-velobike-skat': 0,
  'part:handlebar:bullhorn-1': 400,
  'part:handlebar:dropbar-1': 550,
  'part:handlebar:ttbar-1': 1250,
  // MTB Handlebars
  'part:mtb-handlebar:mtb-flat-straight': 0,
  'part:mtb-handlebar:mtb-sweepback': 350,
  'part:mtb-handlebar:mtb-riser-low': 450,
  'part:mtb-handlebar:mtb-riser-high': 550,
  'part:mtb-handlebar:mtb-integrated-cockpit': 1350,
  // Stems
  'part:stem:stem-1': 0,
};

export function getDefaultCatalogPrice(itemId: string): number {
  return DEFAULT_CATALOG_PRICES[itemId] ?? 0;
}

export function resolveCatalogItemPrice(
  pricing: Record<string, number> | undefined,
  itemId: string,
  overridePrice?: number
): number {
  if (pricing && Object.prototype.hasOwnProperty.call(pricing, itemId)) {
    return normalizeCatalogPrice(pricing[itemId], 0);
  }
  if (overridePrice !== undefined && Number.isFinite(Number(overridePrice))) {
    return normalizeCatalogPrice(overridePrice, 0);
  }
  return getDefaultCatalogPrice(itemId);
}

export function getSeedAvailabilityCatalog(): DevAvailabilityItem[] {
  const items: DevAvailabilityItem[] = [];

  for (const fs of FRAMESETS) {
    const id = `bike:${fs.id}`;
    items.push({
      id,
      kind: 'bike',
      category: 'fixie',
      name: fs.name,
      subtitle: fs.material,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const fs of ALL_MTB_FRAMESETS) {
    const def = fs.id === 'elves-nandor';
    const id = `bike:${fs.id}`;
    items.push({
      id,
      kind: 'bike',
      category: 'mtb',
      name: fs.name,
      subtitle: fs.material,
      available: def,
      availableForDev: def,
      availableForPlayers: def,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const ws of WHEELSETS) {
    const id = `part:wheelset:${ws.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'fixie',
      name: ws.name,
      subtitle: `Fixie Wheelset · ${ws.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const ws of MTB_WHEELSETS) {
    const id = `part:mtb-wheelset:${ws.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'mtb',
      name: ws.name,
      subtitle: `MTB Wheelset · ${ws.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const cs of CRANKSETS) {
    const id = `part:crankset:${cs.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'fixie',
      name: cs.name,
      subtitle: `Fixie Crankset · ${cs.bcd}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const cs of MTB_CRANKSETS) {
    const id = `part:mtb-crankset:${cs.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'mtb',
      name: cs.name,
      subtitle: `MTB Crankset · ${cs.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const fk of MTB_FORKS) {
    const id = `part:mtb-fork:${fk.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'mtb',
      name: fk.name,
      subtitle: `MTB Fork · ${fk.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const hb of HANDLEBARS) {
    const id = `part:handlebar:${hb.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'fixie',
      name: hb.name,
      subtitle: `Fixie Bar · ${hb.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const hb of MTB_HANDLEBARS) {
    const id = `part:mtb-handlebar:${hb.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'mtb',
      name: hb.name,
      subtitle: `MTB Bar · ${hb.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const st of STEMS) {
    const id = `part:stem:${st.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'all',
      name: st.name,
      subtitle: `Cockpit Stem · ${st.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  for (const ps of PEDAL_STYLES) {
    const id = `part:pedal:${ps.id}`;
    items.push({
      id,
      kind: 'part',
      category: 'all',
      name: ps.name,
      subtitle: `Pedals · ${ps.spec}`,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: getDefaultCatalogPrice(id),
    });
  }

  items.push({
    id: 'part:fixie-fork:stock',
    kind: 'part',
    category: 'fixie',
    name: 'Stock Frame Fork',
    subtitle: 'Fixie Fork · Matched Carbon/Alloy Blade',
    available: true,
    availableForDev: true,
    availableForPlayers: true,
    price: getDefaultCatalogPrice('part:fixie-fork:stock'),
  });

  for (const feat of CODED_FEATURE_CATALOG) {
    items.push({
      id: feat.id,
      kind: 'feature',
      category: feat.category,
      name: feat.name,
      subtitle: feat.subtitle,
      available: true,
      availableForDev: true,
      availableForPlayers: true,
      price: 0,
    });
  }

  return items;
}

export const MTB_PAINT_MODE_COMPAT_OPTIONS: ReadonlyArray<{ id: 'fade' | 'custom'; label: string }> = [
  { id: 'fade', label: 'Factory Team Fade' },
  { id: 'custom', label: 'Custom Paint' },
];

export const CHAIN_STYLE_COMPAT_OPTIONS: ReadonlyArray<{ id: 'standard' | 'olive'; label: string }> = [
  { id: 'standard', label: 'Standard Link' },
  { id: 'olive', label: 'Olive Chain' },
];

export const CHAIN_SLACK_COMPAT_OPTIONS: ReadonlyArray<{ id: string; label: string; value: number }> = [
  { id: '0', label: '0% (Taut)', value: 0 },
  { id: '0.25', label: '25% (Slight)', value: 0.25 },
  { id: '0.5', label: '50% (Street)', value: 0.5 },
  { id: '0.75', label: '75% (Loose)', value: 0.75 },
  { id: '1', label: '100% (Max Slack)', value: 1 },
];

const HEX_COMPAT_KEYS = new Set<DevCompatibilityCategoryKey>([
  'frameColors',
  'accentColors',
  'cockpitColors',
  'chainColors',
]);

export function createDefaultCompatibilityMap(chassis: BikeCategory): DevCompatibilityMap {
  if (chassis === 'mtb') {
    return {
      wheelsets: MTB_WHEELSETS.map((w) => w.id),
      cranksets: MTB_CRANKSETS.map((c) => c.id),
      handlebars: MTB_HANDLEBARS.map((h) => h.id),
      forks: MTB_FORKS.map((f) => f.id),
      stems: STEMS.map((s) => s.id),
      pedals: PEDAL_STYLES.map((p) => p.id),
      wheelSizes: MTB_WHEEL_SIZES.map((s) => s.id),
      tireStyles: TIRE_STYLES.map((t) => t.id),
      mtbPaintModes: MTB_PAINT_MODE_COMPAT_OPTIONS.map((m) => m.id),
      frameColors: FRAME_PALETTE.map((c) => c.hex),
      accentColors: ACCENT_PALETTE.map((c) => c.hex),
      cockpitColors: COCKPIT_OBJ_PALETTE.map((c) => c.hex),
      chainColors: CHAIN_PALETTE.map((c) => c.hex),
      chainStyles: CHAIN_STYLE_COMPAT_OPTIONS.map((s) => s.id),
      chainSlacks: CHAIN_SLACK_COMPAT_OPTIONS.map((s) => s.id),
    };
  }
  return {
    wheelsets: WHEELSETS.map((w) => w.id),
    cranksets: CRANKSETS.map((c) => c.id),
    handlebars: HANDLEBARS.map((h) => h.id),
    forks: ['stock'],
    stems: STEMS.map((s) => s.id),
    pedals: PEDAL_STYLES.map((p) => p.id),
    gearRatios: GEAR_RATIOS.map((g) => g.id),
    tireStyles: TIRE_STYLES.map((t) => t.id),
    tsunamiColorways: TSUNAMI_COLORWAYS.map((c) => c.id),
    frameColors: FRAME_PALETTE.map((c) => c.hex),
    accentColors: ACCENT_PALETTE.map((c) => c.hex),
    cockpitColors: COCKPIT_OBJ_PALETTE.map((c) => c.hex),
    chainColors: CHAIN_PALETTE.map((c) => c.hex),
    chainStyles: CHAIN_STYLE_COMPAT_OPTIONS.map((s) => s.id),
    chainSlacks: CHAIN_SLACK_COMPAT_OPTIONS.map((s) => s.id),
  };
}

export interface DevCompatOption {
  id: string;
  label: string;
  hex?: string;
}

function buildPaletteCompatOptions(
  palette: Array<{ name: string; hex: string }>,
  extraHexes: Array<{ hex?: string; label: string }>
): DevCompatOption[] {
  const seen = new Set<string>();
  const out: DevCompatOption[] = [];
  for (const extra of extraHexes) {
    const clean = typeof extra.hex === 'string' ? extra.hex.trim() : '';
    if (!clean || !/^#[0-9a-fA-F]{6}$/.test(clean)) continue;
    const low = clean.toLowerCase();
    if (seen.has(low)) continue;
    if (palette.some((p) => p.hex.toLowerCase() === low)) continue;
    seen.add(low);
    out.push({ id: clean, label: `${extra.label} (${clean.toUpperCase()})`, hex: clean });
  }
  for (const p of palette) {
    const low = p.hex.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    out.push({ id: p.hex, label: p.name, hex: p.hex });
  }
  return out;
}

export function getCompatibilityOptionsForChassis(
  chassis: BikeCategory,
  customWheelsets: DevCustomWheelsetSpec[] = [],
  customParts: DevCustomPartSpec[] = [],
  bike?: Pick<
    DevCustomBikeSpec,
    'frameColor' | 'accentColor' | 'baseFramesetId' | 'compatibleParts' | 'customFrameColorVariants'
  > | null
): Array<{
  key: DevCompatibilityCategoryKey;
  label: string;
  options: DevCompatOption[];
}> {
  const customWsOptions = customWheelsets
    .filter((w) => w.chassis === chassis)
    .map((w) => ({ id: `custom:${w.id}`, label: `${w.name} (Custom 3D)` }));
  const customByCategory = (cat: DevCustomPartCategory) =>
    customParts
      .filter((p) => p.category === cat && (p.chassis === 'all' || p.chassis === chassis))
      .map((p) => ({ id: `custom:${p.id}`, label: `${p.name} (Custom 3D)` }));

  const customGeneralOptions = customByCategory('part');

  const frameColorOptions = buildPaletteCompatOptions(FRAME_PALETTE, [
    ...(bike?.customFrameColorVariants ?? []).map((v) => ({
      hex: v.hex,
      label: v.name || 'Custom Variant',
    })),
    { hex: bike?.frameColor, label: 'Bike Base Paint' },
    ...(bike?.compatibleParts?.frameColors ?? []).map((hex) => ({
      hex,
      label: 'Custom Paint',
    })),
  ]);
  const accentColorOptions = buildPaletteCompatOptions(ACCENT_PALETTE, [
    { hex: bike?.accentColor, label: 'Bike Base Accent' },
    ...(bike?.compatibleParts?.accentColors ?? []).map((hex) => ({
      hex,
      label: 'Custom Accent',
    })),
  ]);
  const cockpitColorOptions = buildPaletteCompatOptions(
    COCKPIT_OBJ_PALETTE,
    (bike?.compatibleParts?.cockpitColors ?? []).map((hex) => ({
      hex,
      label: 'Custom Cockpit',
    }))
  );
  const chainColorOptions = buildPaletteCompatOptions(
    CHAIN_PALETTE,
    (bike?.compatibleParts?.chainColors ?? []).map((hex) => ({
      hex,
      label: 'Custom Chain',
    }))
  );

  if (chassis === 'mtb') {
    const out: Array<{
      key: DevCompatibilityCategoryKey;
      label: string;
      options: DevCompatOption[];
    }> = [
      {
        key: 'forks',
        label: 'Compatible Forks',
        options: [
          ...MTB_FORKS.map((f) => ({ id: f.id, label: f.name })),
          ...customByCategory('fork'),
        ],
      },
      {
        key: 'wheelsets',
        label: 'Compatible MTB Wheelsets',
        options: [
          ...MTB_WHEELSETS.map((w) => ({ id: w.id, label: w.name })),
          ...customWsOptions,
        ],
      },
      {
        key: 'wheelSizes',
        label: 'Wheel Sizes',
        options: MTB_WHEEL_SIZES.map((w) => ({ id: w.id, label: w.name })),
      },
      {
        key: 'cranksets',
        label: 'Compatible 1x Cranksets',
        options: [
          ...MTB_CRANKSETS.map((c) => ({ id: c.id, label: c.name })),
          ...customByCategory('crankset'),
        ],
      },
      {
        key: 'handlebars',
        label: 'Compatible MTB Bars',
        options: [
          ...MTB_HANDLEBARS.map((h) => ({ id: h.id, label: h.name })),
          ...customByCategory('handlebar'),
        ],
      },
      {
        key: 'stems',
        label: 'Compatible Stems',
        options: [
          ...STEMS.map((s) => ({ id: s.id, label: s.name })),
          ...customByCategory('stem'),
        ],
      },
      {
        key: 'pedals',
        label: 'Compatible Pedals',
        options: [
          ...PEDAL_STYLES.map((p) => ({ id: p.id, label: p.name })),
          ...customByCategory('pedals'),
        ],
      },
      {
        key: 'tireStyles',
        label: 'Sidewall Tires',
        options: TIRE_STYLES.map((t) => ({ id: t.id, label: t.name })),
      },
      {
        key: 'mtbPaintModes',
        label: 'Paint Finish Mode',
        options: MTB_PAINT_MODE_COMPAT_OPTIONS.map((m) => ({ id: m.id, label: m.label })),
      },
      {
        key: 'frameColors',
        label: 'Available Frame Colors',
        options: frameColorOptions,
      },
      {
        key: 'accentColors',
        label: 'Available Accent Colors',
        options: accentColorOptions,
      },
      {
        key: 'cockpitColors',
        label: 'Available Stem & Bar Colors',
        options: cockpitColorOptions,
      },
      {
        key: 'chainColors',
        label: 'Available Chain Colors',
        options: chainColorOptions,
      },
      {
        key: 'chainStyles',
        label: 'Available Chain Styles',
        options: CHAIN_STYLE_COMPAT_OPTIONS.map((s) => ({ id: s.id, label: s.label })),
      },
      {
        key: 'chainSlacks',
        label: 'Available Chain Slack',
        options: CHAIN_SLACK_COMPAT_OPTIONS.map((s) => ({ id: s.id, label: s.label })),
      },
    ];
    if (customGeneralOptions.length > 0) {
      out.push({
        key: 'customParts',
        label: 'Compatible Custom 3D Parts',
        options: customGeneralOptions,
      });
    }
    return out;
  }
  const out: Array<{
    key: DevCompatibilityCategoryKey;
    label: string;
    options: DevCompatOption[];
  }> = [
    {
      key: 'forks',
      label: 'Compatible Track Forks',
      options: [
        { id: 'stock', label: 'Stock Frame Fork' },
        ...customByCategory('fork'),
      ],
    },
    {
      key: 'wheelsets',
      label: 'Compatible Track Wheelsets',
      options: [
        ...WHEELSETS.map((w) => ({ id: w.id, label: w.name })),
        ...customWsOptions,
      ],
    },
    {
      key: 'cranksets',
      label: 'Compatible Track Cranksets',
      options: [
        ...CRANKSETS.map((c) => ({ id: c.id, label: c.name })),
        ...customByCategory('crankset'),
      ],
    },
    {
      key: 'handlebars',
      label: 'Compatible Track Bars',
      options: [
        ...HANDLEBARS.map((h) => ({ id: h.id, label: h.name })),
        ...customByCategory('handlebar'),
      ],
    },
    {
      key: 'stems',
      label: 'Compatible Stems',
      options: [
        ...STEMS.map((s) => ({ id: s.id, label: s.name })),
        ...customByCategory('stem'),
      ],
    },
    {
      key: 'pedals',
      label: 'Compatible Pedals',
      options: [
        ...PEDAL_STYLES.map((p) => ({ id: p.id, label: p.name })),
        ...customByCategory('pedals'),
      ],
    },
    {
      key: 'gearRatios',
      label: 'Compatible Gear Ratios',
      options: GEAR_RATIOS.map((g) => ({ id: g.id, label: g.label })),
    },
    {
      key: 'tireStyles',
      label: 'Sidewall Tires',
      options: TIRE_STYLES.map((t) => ({ id: t.id, label: t.name })),
    },
    ...(bike?.baseFramesetId !== 'custom'
      ? [
          {
            key: 'tsunamiColorways' as const,
            label: 'Available Factory Colorways',
            options: TSUNAMI_COLORWAYS.map((c) => ({ id: c.id, label: c.name, hex: c.hex })),
          },
        ]
      : []),
    {
      key: 'frameColors',
      label: 'Available Frame Colors',
      options: frameColorOptions,
    },
    {
      key: 'accentColors',
      label: 'Available Accent Colors',
      options: accentColorOptions,
    },
    {
      key: 'cockpitColors',
      label: 'Available Stem & Bar Colors',
      options: cockpitColorOptions,
    },
    {
      key: 'chainColors',
      label: 'Available Chain Colors',
      options: chainColorOptions,
    },
    {
      key: 'chainStyles',
      label: 'Available Chain Styles',
      options: CHAIN_STYLE_COMPAT_OPTIONS.map((s) => ({ id: s.id, label: s.label })),
    },
    {
      key: 'chainSlacks',
      label: 'Available Chain Slack',
      options: CHAIN_SLACK_COMPAT_OPTIONS.map((s) => ({ id: s.id, label: s.label })),
    },
  ];
  if (customGeneralOptions.length > 0) {
    out.push({
      key: 'customParts',
      label: 'Compatible Custom 3D Parts',
      options: customGeneralOptions,
    });
  }
  return out;
}

export function createNewDevBikeSpec(opts: {
  id?: string;
  name?: string;
  chassis: BikeCategory;
  baseFramesetId?: string;
  price?: number;
}): DevCustomBikeSpec {
  const nowIso = new Date().toISOString();
  const isMtb = opts.chassis === 'mtb';
  const defaultBase = isMtb ? 'elves-nandor' : 'tsunami-snm100';
  return {
    id: opts.id || `dev-bike-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name:
      (opts.name || '').trim() ||
      (isMtb ? 'Studio Prototype MTB' : 'Studio Prototype Fixie'),
    chassis: opts.chassis,
    description: isMtb
      ? 'Developer Studio custom-fitted MTB Crit chassis'
      : 'Developer Studio custom-fitted Fixed-Gear chassis',
    baseFramesetId: opts.baseFramesetId || defaultBase,
    frameColor: isMtb ? '#e6e8ec' : '#dc2626',
    accentColor: '#f59e0b',
    available: false, // Finished bikes ALWAYS start Unavailable until turned Green in Availability
    price: normalizeCatalogPrice(opts.price, 0),
    fitment: isMtb ? { ...DEFAULT_ELVES_NANDOR_FITMENT } : { ...DEFAULT_TSUNAMI_FITMENT },
    partTransforms: {},
    deletedParts: [],
    importedParts: [],
    compatibleParts: createDefaultCompatibilityMap(opts.chassis),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function cloneDevCustomBikeSpec(bike: DevCustomBikeSpec): DevCustomBikeSpec {
  return JSON.parse(JSON.stringify(bike));
}

export function createStockOverrideBikeSpec(
  stockFramesetId: string,
  existing?: DevCustomBikeSpec | null
): DevCustomBikeSpec {
  const seeds = getInGameStockBikeSeeds();
  const seed =
    seeds.find((s) => s.id === stockFramesetId) ??
    seeds[0];
  const nowIso = new Date().toISOString();
  const defaultPrice = getDefaultCatalogPrice(`bike:${seed.id}`);

  if (existing) {
    const cloned = cloneDevCustomBikeSpec(existing);
    return {
      ...cloned,
      id: seed.id,
      baseFramesetId: seed.id,
      chassis: seed.chassis,
      price: normalizeCatalogPrice(cloned.price, defaultPrice),
      isStockOverride: true,
    };
  }

  return {
    id: seed.id,
    name: seed.name,
    chassis: seed.chassis,
    description: seed.description,
    baseFramesetId: seed.id,
    frameColor: seed.factoryHex,
    accentColor: '#f59e0b',
    available: seed.defaultAvailable,
    price: defaultPrice,
    isStockOverride: true,
    fitment:
      seed.chassis === 'mtb'
        ? { ...(seed.id === 'elves-nandor' ? DEFAULT_ELVES_NANDOR_FITMENT : DEFAULT_FITMENT) }
        : { ...DEFAULT_TSUNAMI_FITMENT },
    partTransforms: {},
    deletedParts: [],
    importedParts: [],
    compatibleParts: createDefaultCompatibilityMap(seed.chassis),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Forces `available: false` when finishing a newly created bike so it must be explicitly
 * enabled (Green) in the Availability tab before players & dev can use it.
 */
export function finalizeNewDevBikeSpec(spec: DevCustomBikeSpec): DevCustomBikeSpec {
  const nowIso = new Date().toISOString();
  return {
    ...spec,
    name: spec.name.trim().slice(0, 48) || 'Studio Prototype Bike',
    price: normalizeCatalogPrice(spec.price, 0),
    available: false,
    updatedAt: nowIso,
  };
}

const VALID_DEV_IMPORTED_SLOTS = new Set<DevImportedPartSlot>([
  'frame',
  'fork',
  'handlebar',
  'stem',
  'frontWheel',
  'rearWheel',
  'crankset',
  'leftPedal',
  'rightPedal',
  'pedals',
  'saddle',
  'seatpost',
  'leftBrakeLever',
  'rightBrakeLever',
  'shifter',
  'accessory',
]);

function normalizeDevMaterialOverride(rawMat: unknown): DevMaterialTextureOverride | null {
  if (!rawMat || typeof rawMat !== 'object') return null;
  const mo = rawMat as Record<string, unknown>;
  const out: DevMaterialTextureOverride = {};
  const clamp = (v: unknown, min: number, max: number): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Number(n.toFixed(4)))) : undefined;
  };
  const safeTexUri = (v: unknown): string | null | undefined => {
    if (v === null) return null;
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    if (!t) return null;
    if (t.startsWith('data:image/') || t.startsWith('/api/dev/assets/')) return t;
    return undefined;
  };
  if (typeof mo.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(mo.colorHex.trim())) {
    out.colorHex = mo.colorHex.trim();
  }
  const roughness = clamp(mo.roughness, 0, 1);
  if (roughness !== undefined) out.roughness = roughness;
  const metalness = clamp(mo.metalness, 0, 1);
  if (metalness !== undefined) out.metalness = metalness;
  const opacity = clamp(mo.opacity, 0, 1);
  if (opacity !== undefined) out.opacity = opacity;
  const alphaTest = clamp(mo.alphaTest, 0, 1);
  if (alphaTest !== undefined) out.alphaTest = alphaTest;
  if (typeof mo.transparent === 'boolean') out.transparent = mo.transparent;
  if (typeof mo.doubleSided === 'boolean') out.doubleSided = mo.doubleSided;
  const normalScale = clamp(mo.normalScale, 0, 5);
  if (normalScale !== undefined) out.normalScale = normalScale;
  const displacementScale = clamp(mo.displacementScale, -0.5, 0.5);
  if (displacementScale !== undefined) out.displacementScale = displacementScale;
  const displacementBias = clamp(mo.displacementBias, -0.5, 0.5);
  if (displacementBias !== undefined) out.displacementBias = displacementBias;
  const mapUri = safeTexUri(mo.mapDataUri);
  if (mapUri !== undefined) out.mapDataUri = mapUri;
  const alphaUri = safeTexUri(mo.alphaMapDataUri);
  if (alphaUri !== undefined) out.alphaMapDataUri = alphaUri;
  const roughUri = safeTexUri(mo.roughnessMapDataUri);
  if (roughUri !== undefined) out.roughnessMapDataUri = roughUri;
  const metalUri = safeTexUri(mo.metalnessMapDataUri);
  if (metalUri !== undefined) out.metalnessMapDataUri = metalUri;
  const normUri = safeTexUri(mo.normalMapDataUri);
  if (normUri !== undefined) out.normalMapDataUri = normUri;
  const dispUri = safeTexUri(mo.displacementMapDataUri);
  if (dispUri !== undefined) out.displacementMapDataUri = dispUri;
  return Object.keys(out).length > 0 ? out : null;
}

export function normalizeDevImportedPartSpec(
  raw: unknown,
  forcedSlot?: DevImportedPartSlot
): DevImportedPartSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const po = raw as Record<string, unknown>;
  const pid = typeof po.id === 'string' && po.id.trim() ? po.id.trim().slice(0, 120) : '';
  const payloadData = typeof po.payloadData === 'string' ? po.payloadData : '';
  const payloadUrl =
    typeof po.payloadUrl === 'string' && po.payloadUrl.trim()
      ? po.payloadUrl.trim().slice(0, 260)
      : undefined;
  if (!pid || (!payloadData && !payloadUrl)) return null;
  const format =
    po.format === 'obj' ? 'obj' : po.format === 'gltf' ? 'gltf' : 'glb';
  const slot: DevImportedPartSlot = forcedSlot
    ? forcedSlot
    : VALID_DEV_IMPORTED_SLOTS.has(po.slot as DevImportedPartSlot)
    ? (po.slot as DevImportedPartSlot)
    : 'accessory';

  const subPartTransforms: Record<string, DevTransform3D> = {};
  if (po.subPartTransforms && typeof po.subPartTransforms === 'object') {
    for (const [subKey, rawTx] of Object.entries(po.subPartTransforms as Record<string, unknown>)) {
      if (!subKey || !rawTx || typeof rawTx !== 'object') continue;
      subPartTransforms[subKey.slice(0, 80)] = normalizeDevTransform(rawTx as Partial<DevTransform3D>);
    }
  }

  const deletedSubParts: string[] = Array.isArray(po.deletedSubParts)
    ? Array.from(
        new Set(
          po.deletedSubParts
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 80))
        )
      )
    : [];

  const subPartSlots: Record<string, DevImportedPartSlot> = {};
  if (po.subPartSlots && typeof po.subPartSlots === 'object') {
    for (const [subKey, rawSlot] of Object.entries(po.subPartSlots as Record<string, unknown>)) {
      if (subKey && VALID_DEV_IMPORTED_SLOTS.has(rawSlot as DevImportedPartSlot)) {
        subPartSlots[subKey.slice(0, 80)] = rawSlot as DevImportedPartSlot;
      }
    }
  }

  const materialOverrides: Record<string, DevMaterialTextureOverride> = {};
  if (po.materialOverrides && typeof po.materialOverrides === 'object') {
    for (const [matKey, rawMat] of Object.entries(po.materialOverrides as Record<string, unknown>)) {
      if (!matKey) continue;
      const normMat = normalizeDevMaterialOverride(rawMat);
      if (normMat) {
        materialOverrides[matKey.slice(0, 80)] = normMat;
      }
    }
  }

  const catalogPartId =
    typeof po.catalogPartId === 'string' && po.catalogPartId.trim()
      ? po.catalogPartId.trim().slice(0, 120)
      : undefined;

  const isPedal = slot === 'pedals' || slot === 'leftPedal' || slot === 'rightPedal';
  const duplicateBothSides = isPedal && Boolean(po.duplicateBothSides);
  const oppositeSideMode: DevOppositeSideMode | undefined =
    duplicateBothSides &&
    (po.oppositeSideMode === 'mirrorX' ||
      po.oppositeSideMode === 'rotateY180' ||
      po.oppositeSideMode === 'exact')
      ? po.oppositeSideMode
      : undefined;

  return {
    id: pid,
    slot,
    name:
      typeof po.name === 'string' && po.name.trim()
        ? po.name.trim().slice(0, 48)
        : `Imported ${slot}`,
    format,
    payloadData,
    ...(payloadUrl ? { payloadUrl } : {}),
    replaceStockSlot: forcedSlot ? true : Boolean(po.replaceStockSlot),
    ...(duplicateBothSides ? { duplicateBothSides: true } : {}),
    ...(oppositeSideMode ? { oppositeSideMode } : {}),
    ...(catalogPartId ? { catalogPartId } : {}),
    transform: normalizeDevTransform(po.transform as Partial<DevTransform3D> | undefined),
    ...(Object.keys(subPartTransforms).length > 0 ? { subPartTransforms } : {}),
    ...(deletedSubParts.length > 0 ? { deletedSubParts } : {}),
    ...(Object.keys(subPartSlots).length > 0 ? { subPartSlots } : {}),
    ...(Object.keys(materialOverrides).length > 0 ? { materialOverrides } : {}),
  };
}

export function normalizeDevCustomBikeSpec(raw: unknown): DevCustomBikeSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const chassis: BikeCategory = obj.chassis === 'mtb' ? 'mtb' : 'fixie';
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : chassis === 'mtb'
      ? 'Studio MTB'
      : 'Studio Fixie';
  const baseFramesetId =
    typeof obj.baseFramesetId === 'string' && obj.baseFramesetId.trim()
      ? obj.baseFramesetId.trim()
      : chassis === 'mtb'
      ? 'elves-nandor'
      : 'tsunami-snm100';
  const frameColor =
    typeof obj.frameColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.frameColor.trim())
      ? obj.frameColor.trim()
      : '#dc2626';
  const accentColor =
    typeof obj.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accentColor.trim())
      ? obj.accentColor.trim()
      : '#f59e0b';

  const rawFit = obj.fitment && typeof obj.fitment === 'object' ? (obj.fitment as Record<string, unknown>) : {};
  const fitment: Partial<FitmentConfig> = {};
  for (const k of Object.keys(DEFAULT_FITMENT) as Array<keyof FitmentConfig>) {
    if (rawFit[k] !== undefined && Number.isFinite(Number(rawFit[k]))) {
      fitment[k] = Number(rawFit[k]);
    }
  }

  const validSlots = VALID_DEV_IMPORTED_SLOTS;

  const importedParts: DevImportedPartSpec[] = [];
  if (Array.isArray(obj.importedParts)) {
    for (const p of obj.importedParts) {
      const normPart = normalizeDevImportedPartSpec(p);
      if (normPart) {
        importedParts.push(normPart);
      }
    }
  }

  const deletedParts: string[] = Array.isArray(obj.deletedParts)
    ? Array.from(
        new Set(
          obj.deletedParts
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 120))
        )
      )
    : [];

  const partTransforms: Partial<Record<DevImportedPartSlot, DevTransform3D>> = {};
  if (obj.partTransforms && typeof obj.partTransforms === 'object') {
    const pt = obj.partTransforms as Record<string, unknown>;
    for (const slot of validSlots) {
      if (pt[slot] && typeof pt[slot] === 'object') {
        partTransforms[slot] = normalizeDevTransform(pt[slot] as Partial<DevTransform3D>);
      }
    }
  }

  const variantTransforms: Record<string, Partial<Record<DevImportedPartSlot, DevTransform3D>>> = {};
  if (obj.variantTransforms && typeof obj.variantTransforms === 'object') {
    for (const [rawKey, rawSlots] of Object.entries(
      obj.variantTransforms as Record<string, unknown>
    )) {
      const cleanKey = typeof rawKey === 'string' ? normalizeVariantRuleKey(rawKey) : '';
      if (!cleanKey || !rawSlots || typeof rawSlots !== 'object') continue;
      const slotMap: Partial<Record<DevImportedPartSlot, DevTransform3D>> =
        variantTransforms[cleanKey] ? { ...variantTransforms[cleanKey] } : {};
      for (const slot of validSlots) {
        const rawTx = (rawSlots as Record<string, unknown>)[slot];
        if (rawTx && typeof rawTx === 'object') {
          slotMap[slot] = normalizeDevTransform(rawTx as Partial<DevTransform3D>);
        }
      }
      if (Object.keys(slotMap).length > 0) {
        variantTransforms[cleanKey] = slotMap;
      }
    }
  }

  const defaultCompat = createDefaultCompatibilityMap(chassis);
  const compatibleParts: DevCompatibilityMap = { ...defaultCompat };
  if (obj.compatibleParts && typeof obj.compatibleParts === 'object') {
    const cp = obj.compatibleParts as Record<string, unknown>;
    for (const key of Object.keys(defaultCompat) as DevCompatibilityCategoryKey[]) {
      if (Array.isArray(cp[key])) {
        compatibleParts[key] = cp[key].filter((v): v is string => typeof v === 'string');
      }
    }
  }

  const nowIso = new Date().toISOString();
  return {
    id,
    name,
    chassis,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim().slice(0, 140)
        : '',
    baseFramesetId,
    frameColor,
    accentColor,
    available: Boolean(obj.available),
    ...(obj.price !== undefined ? { price: normalizeCatalogPrice(obj.price, 0) } : {}),
    ...(obj.isStockOverride ? { isStockOverride: true } : {}),
    fitment,
    partTransforms,
    ...(Object.keys(variantTransforms).length > 0 ? { variantTransforms } : {}),
    ...(deletedParts.length > 0 ? { deletedParts } : {}),
    ...(obj.disableStem ? { disableStem: true } : {}),
    ...(obj.disableHandlebar ? { disableHandlebar: true } : {}),
    ...(obj.disableFinish ? { disableFinish: true } : {}),
    ...(obj.disableFrameColors ? { disableFrameColors: true } : {}),
    ...(() => {
      const vars = normalizeCustomFrameColorVariants(obj.customFrameColorVariants);
      return vars.length > 0 ? { customFrameColorVariants: vars } : {};
    })(),
    importedParts,
    compatibleParts,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

export function getCustomWheelsetCatalogId(
  ws: Pick<DevCustomWheelsetSpec, 'id' | 'chassis'>
): string {
  return ws.chassis === 'mtb'
    ? `part:mtb-wheelset:custom:${ws.id}`
    : `part:wheelset:custom:${ws.id}`;
}

export function createNewDevWheelsetSpec(opts: {
  id?: string;
  name?: string;
  chassis: BikeCategory;
  spec?: string;
  rollBonus?: number;
  gripBonus?: number;
  available?: boolean;
  price?: number;
}): DevCustomWheelsetSpec {
  const nowIso = new Date().toISOString();
  const isMtb = opts.chassis === 'mtb';
  return {
    id: opts.id || `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name:
      (opts.name || '').trim().slice(0, 48) ||
      (isMtb ? 'Custom MTB Wheelset' : 'Custom Fixie Wheelset'),
    chassis: opts.chassis,
    spec:
      (opts.spec || '').trim().slice(0, 80) ||
      (isMtb ? '25mm Custom 3D · 6-Bolt (Cog Excluded)' : 'Custom 3D Track Rim (Cog Excluded)'),
    rollBonus: Math.max(0.85, Math.min(1.25, Number((opts.rollBonus ?? 1.08).toFixed(3)) || 1.08)),
    gripBonus: Math.max(0.85, Math.min(1.25, Number((opts.gripBonus ?? 1.05).toFixed(3)) || 1.05)),
    available: opts.available !== undefined ? Boolean(opts.available) : true,
    price: normalizeCatalogPrice(opts.price, 0),
    frontWheelPart: null,
    rearWheelPart: null,
    cogTransform: createIdentityDevTransform(),
    showCog: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function cloneDevCustomWheelsetSpec(ws: DevCustomWheelsetSpec): DevCustomWheelsetSpec {
  return JSON.parse(JSON.stringify(ws));
}

export function normalizeDevWheelsetSpec(raw: unknown): DevCustomWheelsetSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const chassis: BikeCategory = obj.chassis === 'mtb' ? 'mtb' : 'fixie';
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : chassis === 'mtb'
      ? 'Custom MTB Wheelset'
      : 'Custom Fixie Wheelset';
  const spec =
    typeof obj.spec === 'string' && obj.spec.trim()
      ? obj.spec.trim().slice(0, 80)
      : chassis === 'mtb'
      ? '25mm Custom 3D · 6-Bolt'
      : 'Custom 3D Track Rim';
  const rawRoll = Number(obj.rollBonus);
  const rollBonus = Number.isFinite(rawRoll)
    ? Math.max(0.85, Math.min(1.25, Number(rawRoll.toFixed(3))))
    : 1.08;
  const rawGrip = Number(obj.gripBonus);
  const gripBonus = Number.isFinite(rawGrip)
    ? Math.max(0.85, Math.min(1.25, Number(rawGrip.toFixed(3))))
    : 1.05;
  const frontWheelPart = obj.frontWheelPart
    ? normalizeDevImportedPartSpec(obj.frontWheelPart, 'frontWheel')
    : null;
  const rearWheelPart = obj.rearWheelPart
    ? normalizeDevImportedPartSpec(obj.rearWheelPart, 'rearWheel')
    : null;
  const cogTransform = normalizeDevTransform(
    obj.cogTransform as Partial<DevTransform3D> | undefined
  );
  const showCog = obj.showCog !== undefined ? Boolean(obj.showCog) : true;
  const nowIso = new Date().toISOString();
  return {
    id,
    name,
    chassis,
    spec,
    rollBonus,
    gripBonus,
    available: obj.available !== undefined ? Boolean(obj.available) : true,
    ...(obj.price !== undefined ? { price: normalizeCatalogPrice(obj.price, 0) } : {}),
    frontWheelPart,
    rearWheelPart,
    cogTransform,
    showCog,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

export function getDevPartSlotCategory(
  slot: DevImportedPartSlot
): DevCustomPartCategory | 'wheelset' {
  switch (slot) {
    case 'fork':
      return 'fork';
    case 'crankset':
      return 'crankset';
    case 'pedals':
    case 'leftPedal':
    case 'rightPedal':
      return 'pedals';
    case 'handlebar':
      return 'handlebar';
    case 'stem':
      return 'stem';
    case 'frontWheel':
    case 'rearWheel':
      return 'wheelset';
    default:
      return 'part';
  }
}

export function getCustomPartCatalogId(
  part: Pick<DevCustomPartSpec, 'id' | 'category' | 'chassis'>
): string {
  switch (part.category) {
    case 'fork':
      return part.chassis === 'mtb'
        ? `part:mtb-fork:custom:${part.id}`
        : `part:fixie-fork:custom:${part.id}`;
    case 'crankset':
      return part.chassis === 'mtb'
        ? `part:mtb-crankset:custom:${part.id}`
        : `part:crankset:custom:${part.id}`;
    case 'pedals':
      return `part:pedal:custom:${part.id}`;
    case 'handlebar':
      return part.chassis === 'mtb'
        ? `part:mtb-handlebar:custom:${part.id}`
        : `part:handlebar:custom:${part.id}`;
    case 'stem':
      return `part:stem:custom:${part.id}`;
    case 'part':
    default:
      return `part:custom-part:custom:${part.id}`;
  }
}

export function getDevCustomPartSlotLabel(slot: DevImportedPartSlot): string {
  switch (slot) {
    case 'fork':
      return 'Fork';
    case 'crankset':
      return 'Crankset';
    case 'pedals':
      return 'Pedals';
    case 'leftPedal':
      return 'Left Pedal';
    case 'rightPedal':
      return 'Right Pedal';
    case 'handlebar':
      return 'Handlebar';
    case 'stem':
      return 'Stem';
    case 'frontWheel':
      return 'Front Wheel';
    case 'rearWheel':
      return 'Rear Wheel';
    case 'saddle':
      return 'Saddle';
    case 'seatpost':
      return 'Seatpost';
    case 'leftBrakeLever':
      return 'Left Brake Lever';
    case 'rightBrakeLever':
      return 'Right Brake Lever';
    case 'shifter':
      return 'Shifter';
    case 'accessory':
      return 'Accessory';
    case 'frame':
      return 'Frame Add-on';
    default:
      return 'Custom Part';
  }
}

export function createNewDevCustomPartSpec(opts: {
  id?: string;
  name?: string;
  chassis?: BikeCategory | 'all';
  slot: DevImportedPartSlot;
  spec?: string;
  available?: boolean;
  price?: number;
  replaceStockSlot?: boolean;
  part: DevImportedPartSpec;
  sourceBikeId?: string;
}): DevCustomPartSpec {
  const nowIso = new Date().toISOString();
  const slotCat = getDevPartSlotCategory(opts.slot);
  const category: DevCustomPartCategory = slotCat === 'wheelset' ? 'part' : slotCat;
  const chassis: BikeCategory | 'all' =
    opts.chassis ??
    (opts.slot === 'leftBrakeLever' || opts.slot === 'rightBrakeLever' || opts.slot === 'shifter'
      ? 'mtb'
      : opts.slot === 'fork' || opts.slot === 'crankset' || opts.slot === 'handlebar'
      ? 'fixie'
      : 'all');
  const id =
    opts.id || `cpart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const cleanName =
    (opts.name || opts.part.name || '').trim().slice(0, 48) ||
    `Custom ${getDevCustomPartSlotLabel(opts.slot)}`;
  return {
    id,
    name: cleanName,
    chassis,
    slot: opts.slot,
    category,
    spec:
      (opts.spec || '').trim().slice(0, 80) ||
      `${opts.part.format.toUpperCase()} 3D · ${getDevCustomPartSlotLabel(opts.slot)}`,
    available: opts.available !== undefined ? Boolean(opts.available) : true,
    price: normalizeCatalogPrice(opts.price, 0),
    replaceStockSlot: opts.replaceStockSlot !== undefined ? Boolean(opts.replaceStockSlot) : opts.part.replaceStockSlot,
    part: {
      ...opts.part,
      slot: opts.slot,
      catalogPartId: id,
    },
    ...(opts.sourceBikeId ? { sourceBikeId: opts.sourceBikeId } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function cloneDevCustomPartSpec(part: DevCustomPartSpec): DevCustomPartSpec {
  return JSON.parse(JSON.stringify(part));
}

export function normalizeDevCustomPartSpec(raw: unknown): DevCustomPartSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const rawSlot = VALID_DEV_IMPORTED_SLOTS.has(obj.slot as DevImportedPartSlot)
    ? (obj.slot as DevImportedPartSlot)
    : undefined;
  const part = normalizeDevImportedPartSpec(obj.part, rawSlot);
  if (!part) return null;
  const slot = part.slot;
  const slotCat = getDevPartSlotCategory(slot);
  const category: DevCustomPartCategory =
    slotCat === 'wheelset'
      ? 'part'
      : (obj.category === 'fork' ||
        obj.category === 'crankset' ||
        obj.category === 'pedals' ||
        obj.category === 'handlebar' ||
        obj.category === 'stem' ||
        obj.category === 'part'
          ? obj.category
          : slotCat);
  const chassis: BikeCategory | 'all' =
    obj.chassis === 'fixie' || obj.chassis === 'mtb' || obj.chassis === 'all'
      ? obj.chassis
      : 'all';
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : part.name || `Custom ${getDevCustomPartSlotLabel(slot)}`;
  const spec =
    typeof obj.spec === 'string' && obj.spec.trim()
      ? obj.spec.trim().slice(0, 80)
      : `${part.format.toUpperCase()} 3D · ${getDevCustomPartSlotLabel(slot)}`;
  const nowIso = new Date().toISOString();
  return {
    id,
    name,
    chassis,
    slot,
    category,
    spec,
    available: obj.available !== undefined ? Boolean(obj.available) : true,
    ...(obj.price !== undefined ? { price: normalizeCatalogPrice(obj.price, 0) } : {}),
    replaceStockSlot:
      obj.replaceStockSlot !== undefined ? Boolean(obj.replaceStockSlot) : Boolean(part.replaceStockSlot),
    part: {
      ...part,
      catalogPartId: id,
    },
    ...(typeof obj.sourceBikeId === 'string' && obj.sourceBikeId.trim()
      ? { sourceBikeId: obj.sourceBikeId.trim().slice(0, 80) }
      : {}),
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

/**
 * Auto-promotes any imported GLB/GLTF/OBJ parts inside a modeled bike (custom or stock override)
 * into distinct selectable Custom 3D Parts / Custom Wheelsets so every imported part becomes
 * individually selectable & priceable in BikeCustomizerModal without overwriting previous parts.
 */
export function extractCustomAssetsFromBike(
  bike: DevCustomBikeSpec,
  existingParts: DevCustomPartSpec[],
  existingWheelsets: DevCustomWheelsetSpec[],
  options?: {
    partPrices?: Record<string, number>;
    defaultPrice?: number;
  }
): {
  bike: DevCustomBikeSpec;
  customParts: DevCustomPartSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  newPartCatalogIds: string[];
  newWheelsetCatalogIds: string[];
} {
  let nextParts = [...existingParts];
  let nextWheelsets = [...existingWheelsets];
  const newPartCatalogIds: string[] = [];
  const newWheelsetCatalogIds: string[] = [];
  const nextCompatible: DevCompatibilityMap = { ...(bike.compatibleParts ?? {}) };
  const addCompat = (key: DevCompatibilityCategoryKey, val: string) => {
    const arr = Array.isArray(nextCompatible[key]) ? [...nextCompatible[key]!] : null;
    if (arr && !arr.includes(val)) {
      arr.push(val);
      nextCompatible[key] = arr;
    }
  };

  const nextImportedParts = bike.importedParts.map((rawPart) => {
    const part = { ...rawPart };
    // A bike's own `frame` slot defines the bike frameset itself unless it already has a catalogPartId
    if (part.slot === 'frame' && !part.catalogPartId) {
      return part;
    }

    const slotCat = getDevPartSlotCategory(part.slot);
    if (slotCat === 'wheelset') {
      const wsId = part.catalogPartId || `ws-${part.id}`;
      const existingIdx = nextWheelsets.findIndex((w) => w.id === wsId);
      const isFront = part.slot === 'frontWheel';
      const nowIso = new Date().toISOString();
      const wsPartClone: DevImportedPartSpec = {
        ...JSON.parse(JSON.stringify(part)),
        catalogPartId: wsId,
      };
      if (existingIdx >= 0) {
        const prev = nextWheelsets[existingIdx];
        const updatedWs: DevCustomWheelsetSpec = {
          ...prev,
          name: part.name || prev.name,
          frontWheelPart: isFront ? wsPartClone : prev.frontWheelPart,
          rearWheelPart: !isFront ? wsPartClone : prev.rearWheelPart,
          updatedAt: nowIso,
        };
        nextWheelsets[existingIdx] = updatedWs;
      } else {
        const createdWs = createNewDevWheelsetSpec({
          id: wsId,
          name: part.name || `Custom ${isFront ? 'Front' : 'Rear'} Wheel`,
          chassis: bike.chassis,
          spec: `${part.format.toUpperCase()} 3D · From ${bike.name}`,
          available: true,
          price: options?.partPrices?.[part.id] ?? options?.defaultPrice ?? 0,
        });
        createdWs.frontWheelPart = isFront ? wsPartClone : null;
        createdWs.rearWheelPart = !isFront ? wsPartClone : null;
        nextWheelsets.push(createdWs);
        newWheelsetCatalogIds.push(getCustomWheelsetCatalogId(createdWs));
        addCompat('wheelsets', `custom:${createdWs.id}`);
      }
      part.catalogPartId = wsId;
      return part;
    }

    const partId = part.catalogPartId || `cpart-${part.id}`;
    const existingIdx = nextParts.findIndex((p) => p.id === partId);
    const partClone: DevImportedPartSpec = {
      ...JSON.parse(JSON.stringify(part)),
      catalogPartId: partId,
    };
    const compatKey: DevCompatibilityCategoryKey =
      slotCat === 'fork'
        ? 'forks'
        : slotCat === 'crankset'
        ? 'cranksets'
        : slotCat === 'handlebar'
        ? 'handlebars'
        : slotCat === 'stem'
        ? 'stems'
        : slotCat === 'pedals'
        ? 'pedals'
        : 'customParts';

    if (existingIdx >= 0) {
      const prev = nextParts[existingIdx];
      nextParts[existingIdx] = {
        ...prev,
        name: part.name || prev.name,
        slot: part.slot,
        category: slotCat,
        replaceStockSlot: part.replaceStockSlot,
        part: partClone,
        updatedAt: new Date().toISOString(),
      };
    } else {
      const chassisForPart: BikeCategory | 'all' =
        slotCat === 'stem' || slotCat === 'pedals' || slotCat === 'part'
          ? part.slot === 'leftBrakeLever' ||
            part.slot === 'rightBrakeLever' ||
            part.slot === 'shifter'
            ? 'mtb'
            : 'all'
          : bike.chassis;
      const createdPart = createNewDevCustomPartSpec({
        id: partId,
        name: part.name,
        chassis: chassisForPart,
        slot: part.slot,
        spec: `${part.format.toUpperCase()} 3D · ${getDevCustomPartSlotLabel(part.slot)} · ${bike.name}`,
        available: true,
        price: options?.partPrices?.[part.id] ?? options?.defaultPrice ?? 0,
        replaceStockSlot: part.replaceStockSlot,
        part: partClone,
        sourceBikeId: bike.id,
      });
      nextParts.push(createdPart);
      newPartCatalogIds.push(getCustomPartCatalogId(createdPart));
      addCompat(compatKey, `custom:${createdPart.id}`);
    }
    part.catalogPartId = partId;
    return part;
  });

  return {
    bike: {
      ...bike,
      importedParts: nextImportedParts,
      compatibleParts: nextCompatible,
    },
    customParts: nextParts,
    customWheelsets: nextWheelsets,
    newPartCatalogIds,
    newWheelsetCatalogIds,
  };
}

export function normalizeStockLimitValue(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(999_999, Math.floor(num));
}

export function normalizeStockLimitsMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = typeof k === 'string' ? k.trim() : '';
    if (!id.startsWith('bike:')) continue;
    const limit = normalizeStockLimitValue(v);
    if (limit > 0) {
      out[id] = limit;
    }
  }
  return out;
}

export function normalizeStockClaimedMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = typeof k === 'string' ? k.trim() : '';
    if (!id.startsWith('bike:')) continue;
    const count = Math.max(0, Math.floor(Number(v) || 0));
    if (count > 0) {
      out[id] = count;
    }
  }
  return out;
}

export function getItemStockInfo(
  itemId: string,
  stockLimits?: Record<string, number> | null,
  stockClaimed?: Record<string, number> | null
): {
  isLimited: boolean;
  limit: number | null;
  claimed: number;
  remaining: number | null;
  soldOut: boolean;
} {
  if (!itemId.startsWith('bike:') || !stockLimits) {
    return { isLimited: false, limit: null, claimed: 0, remaining: null, soldOut: false };
  }
  const rawLimit = stockLimits[itemId];
  const limit = rawLimit !== undefined ? normalizeStockLimitValue(rawLimit) : 0;
  if (limit <= 0) {
    return { isLimited: false, limit: null, claimed: 0, remaining: null, soldOut: false };
  }
  const claimed = Math.max(0, Math.floor(Number(stockClaimed?.[itemId]) || 0));
  const remaining = Math.max(0, limit - claimed);
  return {
    isLimited: true,
    limit,
    claimed,
    remaining,
    soldOut: remaining <= 0,
  };
}

export function applyStockLimitsBatch(
  currentLimits: Record<string, number> | undefined,
  currentClaimed: Record<string, number> | undefined,
  updates: Record<string, unknown>,
  resetClaimIds?: string[]
): {
  stockLimits: Record<string, number>;
  stockClaimed: Record<string, number>;
  changedCount: number;
} {
  const nextLimits = normalizeStockLimitsMap(currentLimits);
  const nextClaimed = normalizeStockClaimedMap(currentClaimed);
  let changedCount = 0;

  for (const [rawId, rawVal] of Object.entries(updates)) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id.startsWith('bike:')) continue;
    const prev = nextLimits[id] ?? 0;
    const next = normalizeStockLimitValue(rawVal);
    if (prev !== next) {
      changedCount += 1;
    }
    if (next > 0) {
      nextLimits[id] = next;
    } else {
      delete nextLimits[id];
    }
  }

  if (Array.isArray(resetClaimIds)) {
    for (const rawId of resetClaimIds) {
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (!id) continue;
      if ((nextClaimed[id] ?? 0) > 0) {
        delete nextClaimed[id];
        changedCount += 1;
      }
    }
  }

  return {
    stockLimits: nextLimits,
    stockClaimed: nextClaimed,
    changedCount,
  };
}

export function buildCatalogItems(
  availability: Record<string, DevAudienceAvailability | boolean>,
  customBikes: DevCustomBikeSpec[],
  stockBikeOverrides: Record<string, DevCustomBikeSpec> = {},
  pricing: Record<string, number> = {},
  customWheelsets: DevCustomWheelsetSpec[] = [],
  customParts: DevCustomPartSpec[] = [],
  stockLimits: Record<string, number> = {},
  stockClaimed: Record<string, number> = {}
): DevAvailabilityItem[] {
  const seed = getSeedAvailabilityCatalog().map((item) => {
    const entry =
      availability[item.id] !== undefined
        ? normalizeAudienceAvailability(availability[item.id], item.available)
        : { dev: item.availableForDev, players: item.availableForPlayers };
    const stockId = item.id.startsWith('bike:') ? item.id.slice(5) : '';
    const stockOverride = stockId ? stockBikeOverrides[stockId] : undefined;
    const price =
      item.kind === 'feature'
        ? 0
        : resolveCatalogItemPrice(pricing, item.id, stockOverride?.price);
    const stock = item.kind === 'bike' ? getItemStockInfo(item.id, stockLimits, stockClaimed) : null;
    return {
      ...item,
      ...(stockOverride ? { isStockModified: true, name: stockOverride.name } : {}),
      available: entry.dev || entry.players,
      availableForDev: entry.dev,
      availableForPlayers: entry.players,
      price,
      ...(stock
        ? {
            stockLimit: stock.limit,
            stockClaimed: stock.claimed,
            stockRemaining: stock.remaining,
          }
        : {}),
    };
  });

  const customItems: DevAvailabilityItem[] = customBikes.map((bike) => {
    const itemId = `bike:dev:${bike.id}`;
    const entry =
      availability[itemId] !== undefined
        ? normalizeAudienceAvailability(availability[itemId], Boolean(bike.available))
        : { dev: Boolean(bike.available), players: Boolean(bike.available) };
    const price = resolveCatalogItemPrice(pricing, itemId, bike.price);
    const stock = getItemStockInfo(itemId, stockLimits, stockClaimed);
    return {
      id: itemId,
      kind: 'bike',
      category: bike.chassis,
      name: bike.name,
      subtitle: `${bike.chassis.toUpperCase()} · ${bike.importedParts.length} 3D asset${
        bike.importedParts.length === 1 ? '' : 's'
      } · Pre-fitted`,
      available: entry.dev || entry.players,
      availableForDev: entry.dev,
      availableForPlayers: entry.players,
      price,
      stockLimit: stock.limit,
      stockClaimed: stock.claimed,
      stockRemaining: stock.remaining,
      isDevCustom: true,
      devBikeId: bike.id,
    };
  });

  const customWheelsetItems: DevAvailabilityItem[] = customWheelsets.map((ws) => {
    const itemId = getCustomWheelsetCatalogId(ws);
    const entry =
      availability[itemId] !== undefined
        ? normalizeAudienceAvailability(availability[itemId], Boolean(ws.available))
        : { dev: Boolean(ws.available), players: Boolean(ws.available) };
    const price = resolveCatalogItemPrice(pricing, itemId, ws.price);
    return {
      id: itemId,
      kind: 'part',
      category: ws.chassis,
      name: ws.name,
      subtitle: `${ws.chassis.toUpperCase()} Custom Wheelset · ${ws.spec}`,
      available: entry.dev || entry.players,
      availableForDev: entry.dev,
      availableForPlayers: entry.players,
      price,
      isDevCustom: true,
    };
  });

  const customPartItems: DevAvailabilityItem[] = customParts.map((part) => {
    const itemId = getCustomPartCatalogId(part);
    const entry =
      availability[itemId] !== undefined
        ? normalizeAudienceAvailability(availability[itemId], Boolean(part.available))
        : { dev: Boolean(part.available), players: Boolean(part.available) };
    const price = resolveCatalogItemPrice(pricing, itemId, part.price);
    return {
      id: itemId,
      kind: 'part',
      category: part.chassis,
      name: part.name,
      subtitle: `${part.chassis === 'all' ? 'ALL' : part.chassis.toUpperCase()} · ${getDevCustomPartSlotLabel(part.slot)} · ${part.spec}`,
      available: entry.dev || entry.players,
      availableForDev: entry.dev,
      availableForPlayers: entry.players,
      price,
      isDevCustom: true,
    };
  });

  return [...customItems, ...customPartItems, ...customWheelsetItems, ...seed];
}

export function isCatalogItemAvailableForUser(
  availability: Record<string, DevAudienceAvailability | boolean> | undefined,
  itemId: string,
  isDevUser: boolean,
  defaultValue = true
): boolean {
  if (!availability) return defaultValue;
  const raw = availability[itemId];
  if (raw !== undefined) {
    if (typeof raw === 'boolean') return raw;
    return isDevUser ? Boolean(raw.dev) : Boolean(raw.players);
  }
  if (itemId.startsWith('bike:dev:')) return false;
  return defaultValue;
}

export function isCatalogItemAvailable(
  availability: Record<string, DevAudienceAvailability | boolean> | undefined,
  itemId: string,
  defaultValue = true
): boolean {
  return isCatalogItemAvailableForUser(availability, itemId, false, defaultValue);
}

export function applyAvailabilityBatch(
  currentAvailability: Record<string, DevAudienceAvailability>,
  customBikes: DevCustomBikeSpec[],
  updates: Record<string, Partial<DevAudienceAvailability> | boolean>,
  customWheelsets: DevCustomWheelsetSpec[] = [],
  customParts: DevCustomPartSpec[] = []
): {
  availability: Record<string, DevAudienceAvailability>;
  customBikes: DevCustomBikeSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  changedCount: number;
} {
  const nextAvail: Record<string, DevAudienceAvailability> = {};
  for (const [k, v] of Object.entries(currentAvailability)) {
    nextAvail[k] = normalizeAudienceAvailability(v, true);
  }
  let changedCount = 0;

  for (const [id, val] of Object.entries(updates)) {
    const fallback = id.startsWith('bike:dev:') ? false : true;
    const prev = nextAvail[id] ?? { dev: fallback, players: fallback };
    let nextEntry: DevAudienceAvailability;
    if (typeof val === 'boolean') {
      nextEntry = { dev: val, players: val };
    } else if (val && typeof val === 'object') {
      nextEntry = {
        dev: val.dev !== undefined ? Boolean(val.dev) : prev.dev,
        players: val.players !== undefined ? Boolean(val.players) : prev.players,
      };
    } else {
      continue;
    }

    if (
      nextAvail[id]?.dev !== nextEntry.dev ||
      nextAvail[id]?.players !== nextEntry.players
    ) {
      changedCount += 1;
    }
    nextAvail[id] = nextEntry;
  }

  const nextCustomBikes = customBikes.map((bike) => {
    const key = `bike:dev:${bike.id}`;
    const entry = nextAvail[key];
    const nextAvailFlag = entry ? entry.dev || entry.players : Boolean(bike.available);
    if (nextAvailFlag === bike.available) return bike;
    return {
      ...bike,
      available: nextAvailFlag,
      updatedAt: new Date().toISOString(),
    };
  });

  const nextCustomWheelsets = customWheelsets.map((ws) => {
    const key = getCustomWheelsetCatalogId(ws);
    const entry = nextAvail[key];
    const nextAvailFlag = entry ? entry.dev || entry.players : Boolean(ws.available);
    if (nextAvailFlag === ws.available) return ws;
    return {
      ...ws,
      available: nextAvailFlag,
      updatedAt: new Date().toISOString(),
    };
  });

  const nextCustomParts = customParts.map((part) => {
    const key = getCustomPartCatalogId(part);
    const entry = nextAvail[key];
    const nextAvailFlag = entry ? entry.dev || entry.players : Boolean(part.available);
    if (nextAvailFlag === part.available) return part;
    return {
      ...part,
      available: nextAvailFlag,
      updatedAt: new Date().toISOString(),
    };
  });

  return {
    availability: nextAvail,
    customBikes: nextCustomBikes,
    customWheelsets: nextCustomWheelsets,
    customParts: nextCustomParts,
    changedCount,
  };
}

/**
 * Returns true when an availability / pricing / stock update changes anything visible
 * to live players. Changes restricted strictly to `dev` flags or items where
 * `players === false` before and after return false so active players are never disturbed.
 */
export function doesAvailabilityUpdateAffectPlayers(params: {
  prevAvailability: Record<string, DevAudienceAvailability | boolean> | undefined;
  nextAvailability: Record<string, DevAudienceAvailability | boolean> | undefined;
  prevPricing?: Record<string, number> | undefined;
  nextPricing?: Record<string, number> | undefined;
  prevStockLimits?: Record<string, number | null> | undefined;
  nextStockLimits?: Record<string, number | null> | undefined;
  resetStockClaims?: readonly string[] | undefined;
}): boolean {
  const prevAvail = params.prevAvailability ?? {};
  const nextAvail = params.nextAvailability ?? {};

  const availKeys = new Set([...Object.keys(prevAvail), ...Object.keys(nextAvail)]);
  for (const key of availKeys) {
    const fallback = key.startsWith('bike:dev:') ? false : true;
    const prevEntry =
      prevAvail[key] !== undefined
        ? normalizeAudienceAvailability(prevAvail[key], fallback)
        : { dev: fallback, players: fallback };
    const nextEntry =
      nextAvail[key] !== undefined
        ? normalizeAudienceAvailability(nextAvail[key], fallback)
        : prevEntry;
    if (prevEntry.players !== nextEntry.players) {
      return true;
    }
  }

  const isPlayerVisible = (key: string): boolean => {
    const fallback = key.startsWith('bike:dev:') ? false : true;
    const raw = nextAvail[key];
    if (raw === undefined) return fallback;
    return normalizeAudienceAvailability(raw, fallback).players;
  };

  if (params.prevPricing || params.nextPricing) {
    const prevP = params.prevPricing ?? {};
    const nextP = params.nextPricing ?? {};
    const priceKeys = new Set([...Object.keys(prevP), ...Object.keys(nextP)]);
    for (const key of priceKeys) {
      if (prevP[key] !== nextP[key] && isPlayerVisible(key)) {
        return true;
      }
    }
  }

  if (params.prevStockLimits || params.nextStockLimits) {
    const prevS = params.prevStockLimits ?? {};
    const nextS = params.nextStockLimits ?? {};
    const stockKeys = new Set([...Object.keys(prevS), ...Object.keys(nextS)]);
    for (const key of stockKeys) {
      const pv = prevS[key] ?? null;
      const nv = nextS[key] ?? null;
      if (pv !== nv && isPlayerVisible(key)) {
        return true;
      }
    }
  }

  if (Array.isArray(params.resetStockClaims) && params.resetStockClaims.length > 0) {
    for (const key of params.resetStockClaims) {
      if (isPlayerVisible(key)) {
        return true;
      }
    }
  }

  return false;
}

export function applyPricingBatch(
  currentPricing: Record<string, number>,
  customBikes: DevCustomBikeSpec[],
  stockBikeOverrides: Record<string, DevCustomBikeSpec>,
  updates: Record<string, unknown>,
  customWheelsets: DevCustomWheelsetSpec[] = [],
  customParts: DevCustomPartSpec[] = []
): {
  pricing: Record<string, number>;
  customBikes: DevCustomBikeSpec[];
  stockBikeOverrides: Record<string, DevCustomBikeSpec>;
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  changedCount: number;
} {
  const nextPricing: Record<string, number> = {};
  for (const [k, v] of Object.entries(currentPricing)) {
    nextPricing[k] = normalizeCatalogPrice(v, getDefaultCatalogPrice(k));
  }

  let changedCount = 0;
  const nowIso = new Date().toISOString();

  for (const [rawId, rawVal] of Object.entries(updates)) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id || id.startsWith('feature:')) continue;
    const prevPrice = resolveCatalogItemPrice(nextPricing, id);
    const nextPrice = normalizeCatalogPrice(rawVal, prevPrice);
    if (prevPrice !== nextPrice) {
      changedCount += 1;
    }
    nextPricing[id] = nextPrice;
  }

  const nextCustomBikes = customBikes.map((bike) => {
    const key = `bike:dev:${bike.id}`;
    if (!Object.prototype.hasOwnProperty.call(nextPricing, key)) return bike;
    const nextPrice = nextPricing[key];
    if (normalizeCatalogPrice(bike.price, 0) === nextPrice) return bike;
    return {
      ...bike,
      price: nextPrice,
      updatedAt: nowIso,
    };
  });

  const nextStockOverrides: Record<string, DevCustomBikeSpec> = { ...stockBikeOverrides };
  for (const [stockId, ov] of Object.entries(nextStockOverrides)) {
    const key = `bike:${stockId}`;
    if (!Object.prototype.hasOwnProperty.call(nextPricing, key)) continue;
    const nextPrice = nextPricing[key];
    if (normalizeCatalogPrice(ov.price, 0) === nextPrice) continue;
    nextStockOverrides[stockId] = {
      ...ov,
      price: nextPrice,
      updatedAt: nowIso,
    };
  }

  const nextCustomWheelsets = customWheelsets.map((ws) => {
    const key = getCustomWheelsetCatalogId(ws);
    if (!Object.prototype.hasOwnProperty.call(nextPricing, key)) return ws;
    const nextPrice = nextPricing[key];
    if (normalizeCatalogPrice(ws.price, 0) === nextPrice) return ws;
    return {
      ...ws,
      price: nextPrice,
      updatedAt: nowIso,
    };
  });

  const nextCustomParts = customParts.map((part) => {
    const key = getCustomPartCatalogId(part);
    if (!Object.prototype.hasOwnProperty.call(nextPricing, key)) return part;
    const nextPrice = nextPricing[key];
    if (normalizeCatalogPrice(part.price, 0) === nextPrice) return part;
    return {
      ...part,
      price: nextPrice,
      updatedAt: nowIso,
    };
  });

  return {
    pricing: nextPricing,
    customBikes: nextCustomBikes,
    stockBikeOverrides: nextStockOverrides,
    customWheelsets: nextCustomWheelsets,
    customParts: nextCustomParts,
    changedCount,
  };
}

export function createInitialVersionState(nowIso = new Date().toISOString()): DevVersionState {
  const initialRelease: DevVersionRelease = {
    id: 'rel-1.0.0',
    version: '1.0.0',
    bumpType: 'initial',
    title: 'V1.0.0 — BRAKELESS Release Baseline',
    notes: [
      '3D Fixed-Gear & MTB Crit physics engine with working pitch-accurate roller chain.',
      'Tsunami SNM100 GLB (5 colorways) + ELVES Nandor, Rigid Forks, Stem 1 OBJ & cockpit models.',
      'Interactive 3D Frame Builder Studio, Handlebar Maker, Custom Freehub Audio & Montage MP4 Studio.',
      'Maps: Alpine Pass, Manila Alleycat, Philippines Free Roam, Criterium Race (10 Bots), 200m Drag Sprint PvP & LCG3 Mega World.',
    ],
    publishedAt: nowIso,
    author: DEV_ACCOUNT_USERNAME,
  };
  return {
    currentVersion: '1.0.0',
    releases: [initialRelease],
  };
}

export const VALID_DEV_MAP_IDS = new Set<MapId>(MAPS.map((m) => m.id));
const VALID_HDRI_FORMATS = new Set<DevHdriFormat>(['hdr', 'exr', 'png', 'jpg', 'webp']);
const VALID_HDRI_FOG_MODES = new Set<DevHdriFogMode>(['horizon', 'map', 'off']);

export function createDefaultMapHdriSpec(
  mapId: MapId,
  overrides?: Partial<DevMapHdriSpec>
): DevMapHdriSpec {
  const nowIso = new Date().toISOString();
  return {
    mapId,
    enabled: true,
    name: `${mapId}-sky`,
    format: 'hdr',
    payloadData: '',
    envIntensity: 1.0,
    backgroundIntensity: 1.0,
    backgroundBlurriness: 0,
    rotationDeg: 0,
    exposure: 1.0,
    useAsEnvironment: true,
    fogMode: 'horizon',
    updatedAt: nowIso,
    ...overrides,
  };
}

export function normalizeDevMapHdriSpec(
  raw: unknown,
  fallbackMapId?: MapId
): DevMapHdriSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawMapId = typeof obj.mapId === 'string' ? (obj.mapId.trim() as MapId) : fallbackMapId;
  if (!rawMapId || !VALID_DEV_MAP_IDS.has(rawMapId)) return null;

  const payloadData = typeof obj.payloadData === 'string' ? obj.payloadData.trim() : '';
  const rawUrl = typeof obj.payloadUrl === 'string' ? obj.payloadUrl.trim().slice(0, 260) : '';
  const payloadUrl =
    rawUrl && (rawUrl.startsWith('/api/dev/assets/') || rawUrl.startsWith('data:'))
      ? rawUrl
      : undefined;

  if (!payloadData && !payloadUrl) return null;

  const rawFmt = typeof obj.format === 'string' ? obj.format.toLowerCase().trim() : 'hdr';
  const format: DevHdriFormat =
    rawFmt === 'jpeg'
      ? 'jpg'
      : VALID_HDRI_FORMATS.has(rawFmt as DevHdriFormat)
      ? (rawFmt as DevHdriFormat)
      : 'hdr';

  const clampNum = (v: unknown, min: number, max: number, fb: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, Number(n.toFixed(4))));
  };

  const rawFog = typeof obj.fogMode === 'string' ? obj.fogMode.trim() : 'horizon';
  const fogMode: DevHdriFogMode = VALID_HDRI_FOG_MODES.has(rawFog as DevHdriFogMode)
    ? (rawFog as DevHdriFogMode)
    : 'horizon';

  return {
    mapId: rawMapId,
    enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : true,
    name:
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 64)
        : `${rawMapId} HDRI`,
    format,
    payloadData,
    ...(payloadUrl ? { payloadUrl } : {}),
    envIntensity: clampNum(obj.envIntensity, 0, 4, 1.0),
    backgroundIntensity: clampNum(obj.backgroundIntensity, 0.05, 4, 1.0),
    backgroundBlurriness: clampNum(obj.backgroundBlurriness, 0, 1, 0),
    rotationDeg: clampNum(obj.rotationDeg, -180, 180, 0),
    exposure: clampNum(obj.exposure, 0.2, 3, 1.0),
    useAsEnvironment: obj.useAsEnvironment !== undefined ? Boolean(obj.useAsEnvironment) : true,
    fogMode,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

export function normalizeDevMapHdriMap(
  raw: unknown
): Partial<Record<MapId, DevMapHdriSpec>> {
  const out: Partial<Record<MapId, DevMapHdriSpec>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const mapId = k as MapId;
    if (!VALID_DEV_MAP_IDS.has(mapId)) continue;
    const norm = normalizeDevMapHdriSpec(val, mapId);
    if (norm) {
      out[mapId] = norm;
    }
  }
  return out;
}

export function createDefaultDevSprintRigPoints(): DevSprintRigPoints {
  return {
    hips: [0, 0, 0],
    torso: [0, 0, 0],
    head: [0, 0, 0],
    leftElbow: [0, 0, 0],
    rightElbow: [0, 0, 0],
    leftHand: [0, 0, 0],
    rightHand: [0, 0, 0],
    leftKnee: [0, 0, 0],
    rightKnee: [0, 0, 0],
  };
}

export function createDefaultDevSprintRigConfig(
  nowIso = new Date().toISOString()
): DevSprintRigConfig {
  return {
    swayAggressiveness: 1.0,
    swaySpeed: 1.0,
    buttSwayAmount: 1.0,
    spineBendDeg: 0,
    spiderLeanAmount: 1.0,
    spiderForwardShift: 0.05,
    spiderHipDrop: 0.035,
    mirrorBilateral: true,
    points: createDefaultDevSprintRigPoints(),
    headRotationDeg: [0, 0, 0],
    topSpeedCadenceRpm: 0,
    updatedAt: nowIso,
  };
}

export function cloneDevSprintRigConfig(cfg: DevSprintRigConfig): DevSprintRigConfig {
  return JSON.parse(JSON.stringify(cfg));
}

export function normalizeDevSprintRigConfig(
  raw?: Partial<DevSprintRigConfig> | null
): DevSprintRigConfig {
  const def = createDefaultDevSprintRigConfig();
  if (!raw || typeof raw !== 'object') return def;

  const clampNum = (v: unknown, min: number, max: number, fallback: number, dec = 3): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(dec))));
  };

  const clampVec3 = (rawArr: unknown, min = -0.6, max = 0.6, dec = 4): [number, number, number] => {
    if (!Array.isArray(rawArr)) return [0, 0, 0];
    return [
      clampNum(rawArr[0], min, max, 0, dec),
      clampNum(rawArr[1], min, max, 0, dec),
      clampNum(rawArr[2], min, max, 0, dec),
    ];
  };

  const rawPoints =
    raw.points && typeof raw.points === 'object'
      ? (raw.points as Partial<Record<DevSprintRigPointId, unknown>>)
      : {};
  const rawTopCadence = Number(raw.topSpeedCadenceRpm);
  const topSpeedCadenceRpm =
    Number.isFinite(rawTopCadence) && rawTopCadence > 0
      ? Math.max(40, Math.min(200, Math.round(rawTopCadence)))
      : 0;

  return {
    swayAggressiveness: clampNum(raw.swayAggressiveness, 0, 2.5, def.swayAggressiveness, 2),
    swaySpeed: clampNum(raw.swaySpeed, 0.25, 2.0, def.swaySpeed, 2),
    buttSwayAmount: clampNum(raw.buttSwayAmount, 0, 3.0, def.buttSwayAmount, 2),
    spineBendDeg: clampNum(raw.spineBendDeg, -60, 60, def.spineBendDeg, 1),
    spiderLeanAmount: clampNum(raw.spiderLeanAmount, 0, 2.0, def.spiderLeanAmount, 2),
    spiderForwardShift: clampNum(raw.spiderForwardShift, -0.25, 0.35, def.spiderForwardShift, 3),
    spiderHipDrop: clampNum(raw.spiderHipDrop, -0.2, 0.25, def.spiderHipDrop, 3),
    mirrorBilateral: raw.mirrorBilateral !== undefined ? Boolean(raw.mirrorBilateral) : true,
    points: {
      hips: clampVec3(rawPoints.hips),
      torso: clampVec3(rawPoints.torso),
      head: clampVec3(rawPoints.head, -10, 10, 4),
      leftElbow: clampVec3(rawPoints.leftElbow),
      rightElbow: clampVec3(rawPoints.rightElbow),
      leftHand: clampVec3(rawPoints.leftHand),
      rightHand: clampVec3(rawPoints.rightHand),
      leftKnee: clampVec3(rawPoints.leftKnee),
      rightKnee: clampVec3(rawPoints.rightKnee),
    },
    headRotationDeg: clampVec3(raw.headRotationDeg, -85, 85, 1),
    topSpeedCadenceRpm,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : def.updatedAt,
  };
}

export const DEV_SPRINT_DEFAULT_FRAME_KEY = '__default__';

export function normalizeDevSprintRigConfigsMap(
  raw?: Record<string, Partial<DevSprintRigConfig> | null | undefined> | null
): Record<string, DevSprintRigConfig> {
  const out: Record<string, DevSprintRigConfig> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [rawKey, rawVal] of Object.entries(raw)) {
    const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 120) : '';
    if (
      !key ||
      key === DEV_SPRINT_DEFAULT_FRAME_KEY ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    out[key] = normalizeDevSprintRigConfig(rawVal);
  }
  return out;
}

export function hasCustomSprintRigForFrame(
  frameKey: string,
  byBike?: Record<string, DevSprintRigConfig> | null
): boolean {
  if (!frameKey || frameKey === DEV_SPRINT_DEFAULT_FRAME_KEY || !byBike) return false;
  return Object.prototype.hasOwnProperty.call(byBike, frameKey) && Boolean(byBike[frameKey]);
}

export function resolveSprintRigConfigForFrame(
  frameKey: string | null | undefined,
  chassis: BikeCategory = 'fixie',
  fixieFallback?: DevSprintRigConfig | null,
  mtbFallback?: DevSprintRigConfig | null,
  byBike?: Record<string, DevSprintRigConfig> | null
): DevSprintRigConfig {
  if (
    frameKey &&
    frameKey !== DEV_SPRINT_DEFAULT_FRAME_KEY &&
    byBike &&
    Object.prototype.hasOwnProperty.call(byBike, frameKey) &&
    byBike[frameKey]
  ) {
    return normalizeDevSprintRigConfig(byBike[frameKey]);
  }
  return normalizeDevSprintRigConfig(chassis === 'mtb' ? mtbFallback : fixieFallback);
}

export function resolveDevSprintRigConfig(
  source?: {
    sprintConfig?: DevSprintRigConfig | null;
    mtbSprintConfig?: DevSprintRigConfig | null;
    sprintConfigs?: Record<string, DevSprintRigConfig> | null;
  } | null,
  chassis: BikeCategory = 'fixie',
  frameKey: string | null = null
): DevSprintRigConfig {
  return resolveSprintRigConfigForFrame(
    frameKey,
    chassis,
    source?.sprintConfig,
    source?.mtbSprintConfig,
    source?.sprintConfigs
  );
}

export const MIN_FRAME_TUNE_WEIGHT_KG = 3.5;
export const MAX_FRAME_TUNE_WEIGHT_KG = 22.0;
export const MIN_FRAME_TUNE_ACCEL = 0.35;
export const MAX_FRAME_TUNE_ACCEL = 2.0;
export const MIN_FRAME_TUNE_HOP_HEIGHT_M = 0.15;
export const MAX_FRAME_TUNE_HOP_HEIGHT_M = 2.2;
export const DEFAULT_FRAME_TUNE_HOP_HEIGHT_M = 0.65;
export const MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG = 10;
export const MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG = 72;
export const DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG = 36;

export function getBikeTuneFrameKeyForConfig(
  cfg: Pick<BikeConfig, 'category' | 'frameset' | 'mtbFrameset' | 'devBikeId'>
): string {
  if (cfg.devBikeId) {
    return `dev:${cfg.devBikeId}`;
  }
  const stockId = cfg.category === 'mtb' ? cfg.mtbFrameset : cfg.frameset;
  return `stock:${stockId}`;
}

export function getDefaultFrameWeightKg(
  frameKey: string,
  chassis?: BikeCategory
): number {
  if (frameKey.startsWith('stock:')) {
    const id = frameKey.slice(6);
    const fixieMatch = FRAMESETS.find((f) => f.id === id);
    if (fixieMatch) return fixieMatch.weightKg;
    const mtbMatch = ALL_MTB_FRAMESETS.find((f) => f.id === id);
    if (mtbMatch) return mtbMatch.weightKg;
    if (id === 'custom') return 7.1;
  }
  return chassis === 'mtb' ? 8.2 : 7.4;
}

export function createDefaultDevBikeTuneSpec(
  frameKey: string,
  chassis?: BikeCategory,
  nowIso = new Date().toISOString()
): DevBikeTuneSpec {
  return {
    frameKey,
    weightKg: getDefaultFrameWeightKg(frameKey, chassis),
    accelFactor: 1.0,
    hopHeightM: DEFAULT_FRAME_TUNE_HOP_HEIGHT_M,
    wheelieAngleDeg: DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG,
    updatedAt: nowIso,
  };
}

export function normalizeDevBikeTuneSpec(
  raw: unknown,
  fallbackKey?: string
): DevBikeTuneSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<DevBikeTuneSpec>;
  const frameKey =
    typeof obj.frameKey === 'string' && obj.frameKey.trim()
      ? obj.frameKey.trim().slice(0, 120)
      : fallbackKey?.trim() ?? '';
  if (!frameKey) return null;
  const defWeight = getDefaultFrameWeightKg(frameKey);
  const rawW = Number(obj.weightKg);
  const weightKg = Number.isFinite(rawW)
    ? Math.max(MIN_FRAME_TUNE_WEIGHT_KG, Math.min(MAX_FRAME_TUNE_WEIGHT_KG, Number(rawW.toFixed(2))))
    : defWeight;
  const rawA = Number(obj.accelFactor);
  const accelFactor = Number.isFinite(rawA)
    ? Math.max(MIN_FRAME_TUNE_ACCEL, Math.min(MAX_FRAME_TUNE_ACCEL, Number(rawA.toFixed(2))))
    : 1.0;
  const rawHop = Number(obj.hopHeightM);
  const hopHeightM = Number.isFinite(rawHop)
    ? Math.max(
        MIN_FRAME_TUNE_HOP_HEIGHT_M,
        Math.min(MAX_FRAME_TUNE_HOP_HEIGHT_M, Number(rawHop.toFixed(2)))
      )
    : DEFAULT_FRAME_TUNE_HOP_HEIGHT_M;
  const rawWheelie = Number(obj.wheelieAngleDeg);
  const wheelieAngleDeg = Number.isFinite(rawWheelie)
    ? Math.max(
        MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG,
        Math.min(MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG, Math.round(rawWheelie))
      )
    : DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG;
  return {
    frameKey,
    weightKg,
    accelFactor,
    hopHeightM,
    wheelieAngleDeg,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

export function normalizeDevBikeTunesMap(raw: unknown): Record<string, DevBikeTuneSpec> {
  const out: Record<string, DevBikeTuneSpec> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const norm = normalizeDevBikeTuneSpec(val, k);
    if (norm) {
      out[norm.frameKey] = norm;
    }
  }
  return out;
}

export function resolveFrameWeightKg(
  frameKey: string,
  bikeTunes?: Record<string, DevBikeTuneSpec> | null,
  chassis?: BikeCategory
): number {
  const tune = bikeTunes?.[frameKey];
  if (tune && Number.isFinite(tune.weightKg)) {
    return Math.max(MIN_FRAME_TUNE_WEIGHT_KG, Math.min(MAX_FRAME_TUNE_WEIGHT_KG, tune.weightKg));
  }
  return getDefaultFrameWeightKg(frameKey, chassis);
}

export function resolveFrameAccelFactor(
  frameKey: string,
  bikeTunes?: Record<string, DevBikeTuneSpec> | null
): number {
  const tune = bikeTunes?.[frameKey];
  if (tune && Number.isFinite(tune.accelFactor)) {
    return Math.max(MIN_FRAME_TUNE_ACCEL, Math.min(MAX_FRAME_TUNE_ACCEL, tune.accelFactor));
  }
  return 1.0;
}

export function resolveFrameHopHeightM(
  frameKey: string,
  bikeTunes?: Record<string, DevBikeTuneSpec> | null
): number {
  const tune = bikeTunes?.[frameKey];
  if (tune && typeof tune.hopHeightM === 'number' && Number.isFinite(tune.hopHeightM)) {
    return Math.max(
      MIN_FRAME_TUNE_HOP_HEIGHT_M,
      Math.min(MAX_FRAME_TUNE_HOP_HEIGHT_M, tune.hopHeightM)
    );
  }
  return DEFAULT_FRAME_TUNE_HOP_HEIGHT_M;
}

export function resolveFrameWheelieAngleDeg(
  frameKey: string,
  bikeTunes?: Record<string, DevBikeTuneSpec> | null
): number {
  const tune = bikeTunes?.[frameKey];
  if (
    tune &&
    typeof tune.wheelieAngleDeg === 'number' &&
    Number.isFinite(tune.wheelieAngleDeg)
  ) {
    return Math.max(
      MIN_FRAME_TUNE_WHEELIE_ANGLE_DEG,
      Math.min(MAX_FRAME_TUNE_WHEELIE_ANGLE_DEG, Math.round(tune.wheelieAngleDeg))
    );
  }
  return DEFAULT_FRAME_TUNE_WHEELIE_ANGLE_DEG;
}

export interface TunableFrameDescriptor {
  frameKey: string;
  label: string;
  chassis: BikeCategory;
  isCustomBike: boolean;
  devBikeId: string | null;
  stockFramesetId: string | null;
  defaultWeightKg: number;
}

export function listAllTunableFrames(
  studio: Pick<DevStudioState | DevPublicState, 'customBikes' | 'stockBikeOverrides'>
): TunableFrameDescriptor[] {
  const list: TunableFrameDescriptor[] = [];
  for (const fs of FRAMESETS) {
    if (fs.id === 'custom') continue;
    const ov = studio.stockBikeOverrides?.[fs.id];
    list.push({
      frameKey: `stock:${fs.id}`,
      label: ov?.name?.trim() ? `${ov.name} (Stock)` : `${fs.name} (Stock Fixie)`,
      chassis: 'fixie',
      isCustomBike: false,
      devBikeId: null,
      stockFramesetId: fs.id,
      defaultWeightKg: fs.weightKg,
    });
  }
  for (const fs of ALL_MTB_FRAMESETS) {
    const ov = studio.stockBikeOverrides?.[fs.id];
    list.push({
      frameKey: `stock:${fs.id}`,
      label: ov?.name?.trim() ? `${ov.name} (Stock)` : `${fs.name} (Stock MTB)`,
      chassis: 'mtb',
      isCustomBike: false,
      devBikeId: null,
      stockFramesetId: fs.id,
      defaultWeightKg: fs.weightKg,
    });
  }
  for (const cb of studio.customBikes ?? []) {
    list.push({
      frameKey: `dev:${cb.id}`,
      label: `${cb.name} (Dev ${cb.chassis === 'mtb' ? 'MTB' : 'Fixie'})`,
      chassis: cb.chassis,
      isCustomBike: true,
      devBikeId: cb.id,
      stockFramesetId: null,
      defaultWeightKg: getDefaultFrameWeightKg(`dev:${cb.id}`, cb.chassis),
    });
  }
  list.push({
    frameKey: 'stock:custom',
    label: 'Player Custom Geometry Frame (Fixie)',
    chassis: 'fixie',
    isCustomBike: false,
    devBikeId: null,
    stockFramesetId: 'custom',
    defaultWeightKg: 7.1,
  });
  return list;
}

export function getOppositeSprintPointId(
  id: DevSprintRigPointId
): DevSprintRigPointId | null {
  switch (id) {
    case 'leftElbow':
      return 'rightElbow';
    case 'rightElbow':
      return 'leftElbow';
    case 'leftHand':
      return 'rightHand';
    case 'rightHand':
      return 'leftHand';
    case 'leftKnee':
      return 'rightKnee';
    case 'rightKnee':
      return 'leftKnee';
    default:
      return null;
  }
}

/**
 * Updates a sprint rig constraint point and, if `mirrorBilateral` is active,
 * automatically mirrors its X coordinate (-X) onto the opposite side.
 */
export function updateSprintRigPointWithMirror(
  cfg: DevSprintRigConfig,
  pointId: DevSprintRigPointId,
  nextVec: [number, number, number]
): DevSprintRigConfig {
  const lim = pointId === 'head' ? 10 : 0.6;
  const clamp = (n: number) =>
    Number.isFinite(n) ? Math.max(-lim, Math.min(lim, Number(n.toFixed(4)))) : 0;
  const clean: [number, number, number] = [clamp(nextVec[0]), clamp(nextVec[1]), clamp(nextVec[2])];
  const nextPoints: DevSprintRigPoints = {
    ...cfg.points,
    [pointId]: clean,
  };
  if (cfg.mirrorBilateral) {
    const opp = getOppositeSprintPointId(pointId);
    if (opp) {
      nextPoints[opp] = [Number((-clean[0]).toFixed(4)), clean[1], clean[2]];
    }
  }
  return {
    ...cfg,
    points: nextPoints,
    updatedAt: new Date().toISOString(),
  };
}

export function mirrorAllSprintPointsFromSide(
  cfg: DevSprintRigConfig,
  sourceSide: 'left' | 'right'
): DevSprintRigConfig {
  const nextPoints: DevSprintRigPoints = { ...cfg.points };
  const pairs: Array<[DevSprintRigPointId, DevSprintRigPointId]> = [
    ['leftElbow', 'rightElbow'],
    ['leftHand', 'rightHand'],
    ['leftKnee', 'rightKnee'],
  ];
  for (const [lKey, rKey] of pairs) {
    const src = sourceSide === 'left' ? nextPoints[lKey] : nextPoints[rKey];
    const mirrored: [number, number, number] = [Number((-src[0]).toFixed(4)), src[1], src[2]];
    if (sourceSide === 'left') {
      nextPoints[rKey] = mirrored;
    } else {
      nextPoints[lKey] = mirrored;
    }
  }
  return {
    ...cfg,
    points: nextPoints,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultDevCharacterRigConfig(
  nowIso = new Date().toISOString()
): DevCharacterRigConfig {
  return {
    overallScale: 1.0,
    torsoLengthScale: 1.0,
    torsoWidthScale: 1.0,
    torsoDepthScale: 1.0,
    headScale: 1.0,
    shoulderWidthScale: 1.0,
    armLengthScale: 1.0,
    armThicknessScale: 1.0,
    legLengthScale: 1.0,
    legThicknessScale: 1.0,
    footScale: 1.0,
    hipHeightOffset: 0,
    hipForwardOffset: 0,
    torsoLeanBiasDeg: 0,
    spineBendDeg: 0,
    headHeightOffset: 0,
    headForwardOffset: 0,
    headSideOffset: 0,
    shoulderForwardOffset: 0,
    handReachOffset: 0,
    handSideOffset: 0,
    handHeightOffset: 0,
    footHeightOffset: 0,
    footForwardOffset: 0,
    kneeOutwardOffset: 0,
    updatedAt: nowIso,
  };
}

export const DEV_CHARACTER_STOP_OFFSET_KEYS = [
  'hipHeightOffset',
  'hipForwardOffset',
  'hipSideOffset',
  'torsoLeanBiasDeg',
  'spineBendDeg',
  'headHeightOffset',
  'headForwardOffset',
  'headSideOffset',
  'handReachOffset',
  'handSideOffset',
  'handHeightOffset',
  'footHeightOffset',
  'footForwardOffset',
  'kneeOutwardOffset',
] as const;

export function createDefaultDevCharacterStopOffsets(): DevCharacterStopOffsets {
  return {
    hipHeightOffset: 0,
    hipForwardOffset: 0,
    hipSideOffset: 0,
    torsoLeanBiasDeg: 0,
    spineBendDeg: 0,
    headHeightOffset: 0,
    headForwardOffset: 0,
    headSideOffset: 0,
    handReachOffset: 0,
    handSideOffset: 0,
    handHeightOffset: 0,
    footHeightOffset: 0,
    footForwardOffset: 0,
    kneeOutwardOffset: 0,
  };
}

export function extractStopOffsetsFromCharacterRig(
  cfg: Pick<
    DevCharacterRigConfig,
    | 'hipHeightOffset'
    | 'hipForwardOffset'
    | 'torsoLeanBiasDeg'
    | 'spineBendDeg'
    | 'headHeightOffset'
    | 'headForwardOffset'
    | 'headSideOffset'
    | 'handReachOffset'
    | 'handSideOffset'
    | 'handHeightOffset'
    | 'footHeightOffset'
    | 'footForwardOffset'
    | 'kneeOutwardOffset'
  >
): DevCharacterStopOffsets {
  return {
    hipHeightOffset: cfg.hipHeightOffset,
    hipForwardOffset: cfg.hipForwardOffset,
    hipSideOffset: 0,
    torsoLeanBiasDeg: cfg.torsoLeanBiasDeg,
    spineBendDeg: cfg.spineBendDeg,
    headHeightOffset: cfg.headHeightOffset,
    headForwardOffset: cfg.headForwardOffset,
    headSideOffset: cfg.headSideOffset,
    handReachOffset: cfg.handReachOffset,
    handSideOffset: cfg.handSideOffset,
    handHeightOffset: cfg.handHeightOffset,
    footHeightOffset: cfg.footHeightOffset,
    footForwardOffset: cfg.footForwardOffset,
    kneeOutwardOffset: cfg.kneeOutwardOffset,
  };
}

export function normalizeDevCharacterStopOffsets(
  raw?: Partial<DevCharacterStopOffsets> | null
): DevCharacterStopOffsets {
  const def = createDefaultDevCharacterStopOffsets();
  if (!raw || typeof raw !== 'object') return def;

  const clampNum = (v: unknown, min: number, max: number, fallback: number, dec = 3): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(dec))));
  };

  return {
    hipHeightOffset: clampNum(raw.hipHeightOffset, -0.35, 0.35, def.hipHeightOffset, 3),
    hipForwardOffset: clampNum(raw.hipForwardOffset, -0.35, 0.35, def.hipForwardOffset, 3),
    hipSideOffset: clampNum(raw.hipSideOffset, -0.35, 0.35, def.hipSideOffset, 3),
    torsoLeanBiasDeg: clampNum(raw.torsoLeanBiasDeg, -45, 45, def.torsoLeanBiasDeg, 2),
    spineBendDeg: clampNum(raw.spineBendDeg, -60, 60, def.spineBendDeg, 1),
    headHeightOffset: clampNum(raw.headHeightOffset, -10, 10, def.headHeightOffset, 3),
    headForwardOffset: clampNum(raw.headForwardOffset, -10, 10, def.headForwardOffset, 3),
    headSideOffset: clampNum(raw.headSideOffset, -10, 10, def.headSideOffset, 3),
    handReachOffset: clampNum(raw.handReachOffset, -0.25, 0.25, def.handReachOffset, 3),
    handSideOffset: clampNum(raw.handSideOffset, -0.2, 0.2, def.handSideOffset, 3),
    handHeightOffset: clampNum(raw.handHeightOffset, -0.2, 0.2, def.handHeightOffset, 3),
    footHeightOffset: clampNum(raw.footHeightOffset, -0.2, 0.2, def.footHeightOffset, 3),
    footForwardOffset: clampNum(raw.footForwardOffset, -0.2, 0.2, def.footForwardOffset, 3),
    kneeOutwardOffset: clampNum(raw.kneeOutwardOffset, -0.25, 0.25, def.kneeOutwardOffset, 3),
  };
}

export function areCharacterStopOffsetsEqual(
  a?: DevCharacterStopOffsets | null,
  b?: DevCharacterStopOffsets | null
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  for (const key of DEV_CHARACTER_STOP_OFFSET_KEYS) {
    if (Math.abs((a[key] ?? 0) - (b[key] ?? 0)) > 1e-4) return false;
  }
  return true;
}

export function cloneDevCharacterRigConfig(
  cfg: DevCharacterRigConfig
): DevCharacterRigConfig {
  return {
    ...cfg,
    ...(cfg.stopOffsets ? { stopOffsets: { ...cfg.stopOffsets } } : {}),
  };
}

export function normalizeDevCharacterRigConfig(
  raw?: Partial<DevCharacterRigConfig> | null
): DevCharacterRigConfig {
  const def = createDefaultDevCharacterRigConfig();
  if (!raw || typeof raw !== 'object') return def;

  const clampNum = (v: unknown, min: number, max: number, fallback: number, dec = 3): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(dec))));
  };

  return {
    overallScale: clampNum(raw.overallScale, 0.55, 1.65, def.overallScale, 3),
    // Per-part stretch/scale fields are locked to 1.0 so only whole-character scaling is permitted
    torsoLengthScale: 1,
    torsoWidthScale: 1,
    torsoDepthScale: 1,
    headScale: 1,
    shoulderWidthScale: 1,
    armLengthScale: 1,
    armThicknessScale: 1,
    legLengthScale: 1,
    legThicknessScale: 1,
    footScale: 1,
    hipHeightOffset: clampNum(raw.hipHeightOffset, -0.35, 0.35, def.hipHeightOffset, 3),
    hipForwardOffset: clampNum(raw.hipForwardOffset, -0.35, 0.35, def.hipForwardOffset, 3),
    torsoLeanBiasDeg: clampNum(raw.torsoLeanBiasDeg, -45, 45, def.torsoLeanBiasDeg, 2),
    spineBendDeg: clampNum(raw.spineBendDeg, -60, 60, def.spineBendDeg, 1),
    headHeightOffset: clampNum(raw.headHeightOffset, -10, 10, def.headHeightOffset, 3),
    headForwardOffset: clampNum(raw.headForwardOffset, -10, 10, def.headForwardOffset, 3),
    headSideOffset: clampNum(raw.headSideOffset, -10, 10, def.headSideOffset, 3),
    shoulderForwardOffset: 0,
    handReachOffset: clampNum(raw.handReachOffset, -0.25, 0.25, def.handReachOffset, 3),
    handSideOffset: clampNum(raw.handSideOffset, -0.2, 0.2, def.handSideOffset, 3),
    handHeightOffset: clampNum(raw.handHeightOffset, -0.2, 0.2, def.handHeightOffset, 3),
    footHeightOffset: clampNum(raw.footHeightOffset, -0.2, 0.2, def.footHeightOffset, 3),
    footForwardOffset: clampNum(raw.footForwardOffset, -0.2, 0.2, def.footForwardOffset, 3),
    kneeOutwardOffset: clampNum(raw.kneeOutwardOffset, -0.25, 0.25, def.kneeOutwardOffset, 3),
    ...(raw.stopOffsets && typeof raw.stopOffsets === 'object'
      ? { stopOffsets: normalizeDevCharacterStopOffsets(raw.stopOffsets) }
      : {}),
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : def.updatedAt,
  };
}

export const DEV_CHARACTER_DEFAULT_FRAME_KEY = '__default__';

export function normalizeDevCharacterRigConfigsMap(
  raw?: Record<string, Partial<DevCharacterRigConfig> | null | undefined> | null
): Record<string, DevCharacterRigConfig> {
  const out: Record<string, DevCharacterRigConfig> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [rawKey, rawVal] of Object.entries(raw)) {
    const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 120) : '';
    if (
      !key ||
      key === DEV_CHARACTER_DEFAULT_FRAME_KEY ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    out[key] = normalizeDevCharacterRigConfig(rawVal);
  }
  return out;
}

export function hasCustomCharacterRigForFrame(
  frameKey: string,
  byBike?: Record<string, DevCharacterRigConfig> | null
): boolean {
  if (!frameKey || frameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY || !byBike) return false;
  return Object.prototype.hasOwnProperty.call(byBike, frameKey) && Boolean(byBike[frameKey]);
}

export function resolveCharacterRigConfigForFrame(
  frameKey: string | null | undefined,
  fallback?: DevCharacterRigConfig | null,
  byBike?: Record<string, DevCharacterRigConfig> | null
): DevCharacterRigConfig {
  if (
    frameKey &&
    frameKey !== DEV_CHARACTER_DEFAULT_FRAME_KEY &&
    byBike &&
    Object.prototype.hasOwnProperty.call(byBike, frameKey) &&
    byBike[frameKey]
  ) {
    return normalizeDevCharacterRigConfig(byBike[frameKey]);
  }
  return normalizeDevCharacterRigConfig(fallback);
}

export function createDefaultDevCameraPoseConfig(
  target: DevCameraPresetTarget
): DevCameraPoseConfig {
  return {
    pos: [0, 0, 0],
    rotDeg: [0, 0, 0],
    fov: target === 'chest' ? 92 : 82,
  };
}

export function normalizeDevCameraPoseConfig(
  raw: Partial<DevCameraPoseConfig> | null | undefined,
  target: DevCameraPresetTarget
): DevCameraPoseConfig {
  const def = createDefaultDevCameraPoseConfig(target);
  if (!raw || typeof raw !== 'object') return def;

  const clampNum = (v: unknown, min: number, max: number, fallback: number, dec = 3): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Number(n.toFixed(dec))));
  };

  const clampVec3 = (rawArr: unknown, min: number, max: number, dec: number): [number, number, number] => {
    if (!Array.isArray(rawArr)) return [0, 0, 0];
    return [
      clampNum(rawArr[0], min, max, 0, dec),
      clampNum(rawArr[1], min, max, 0, dec),
      clampNum(rawArr[2], min, max, 0, dec),
    ];
  };

  return {
    pos: clampVec3(raw.pos, -0.6, 0.6, 3),
    rotDeg: clampVec3(raw.rotDeg, -85, 85, 1),
    fov: clampNum(raw.fov, 45, 120, def.fov, 0),
  };
}

export function createDefaultDevCameraRigConfig(
  nowIso = new Date().toISOString()
): DevCameraRigConfig {
  return {
    firstPerson: createDefaultDevCameraPoseConfig('firstperson'),
    chest: createDefaultDevCameraPoseConfig('chest'),
    updatedAt: nowIso,
  };
}

export function cloneDevCameraRigConfig(cfg: DevCameraRigConfig): DevCameraRigConfig {
  return {
    firstPerson: {
      pos: [...cfg.firstPerson.pos],
      rotDeg: [...cfg.firstPerson.rotDeg],
      fov: cfg.firstPerson.fov,
    },
    chest: {
      pos: [...cfg.chest.pos],
      rotDeg: [...cfg.chest.rotDeg],
      fov: cfg.chest.fov,
    },
    updatedAt: cfg.updatedAt,
  };
}

export function normalizeDevCameraRigConfig(
  raw?: Partial<DevCameraRigConfig> | null
): DevCameraRigConfig {
  const def = createDefaultDevCameraRigConfig();
  if (!raw || typeof raw !== 'object') return def;
  return {
    firstPerson: normalizeDevCameraPoseConfig(raw.firstPerson, 'firstperson'),
    chest: normalizeDevCameraPoseConfig(raw.chest, 'chest'),
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : def.updatedAt,
  };
}

export function normalizeDevArtworkSpec(raw: unknown): DevArtworkSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `art-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : 'Custom Artwork';
  const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 140) : '';
  const path = typeof obj.path === 'string' && obj.path.trim() ? obj.path.trim() : '';
  if (!path) return null;
  const createdAt = typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString();
  return { id, name, subtitle, path, createdAt };
}

export function createDefaultDevTypographyConfig(
  nowIso = new Date().toISOString()
): DevTypographyConfig {
  return {
    displayFont: 'Space Grotesk',
    bodyFont: 'Inter',
    monoFont: 'JetBrains Mono',
    customFontCssUrl: '',
    headingWeight: 800,
    headingTrackingEm: 0.02,
    uiScalePct: 100,
    updatedAt: nowIso,
  };
}

export function normalizeDevTypographyConfig(raw: unknown): DevTypographyConfig {
  const def = createDefaultDevTypographyConfig();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  const safeFont = (v: unknown, fb: string) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : fb;
  const safeUrl =
    typeof obj.customFontCssUrl === 'string' &&
    /^https?:\/\/[^\s"'<>]+$/i.test(obj.customFontCssUrl.trim())
      ? obj.customFontCssUrl.trim().slice(0, 320)
      : '';
  const clampNum = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };
  return {
    displayFont: safeFont(obj.displayFont, def.displayFont),
    bodyFont: safeFont(obj.bodyFont, def.bodyFont),
    monoFont: safeFont(obj.monoFont, def.monoFont),
    ...(safeUrl ? { customFontCssUrl: safeUrl } : {}),
    headingWeight: Math.round(clampNum(obj.headingWeight, 400, 900, def.headingWeight)),
    headingTrackingEm: Number(clampNum(obj.headingTrackingEm, -0.05, 0.25, def.headingTrackingEm).toFixed(3)),
    uiScalePct: Math.round(clampNum(obj.uiScalePct, 85, 120, def.uiScalePct)),
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : def.updatedAt,
  };
}

export function createDefaultDevMapEarningRule(mapId: MapId): DevMapEarningRule {
  if (mapId === 'philippines-race') {
    return {
      enabled: true,
      baseCash: 0,
      cashPerKm: 0,
      scoreMultiplier: 0,
      winBonus: 1200,
      minDistanceM: 0,
      maxPayout: 25000,
      requireFinish: true,
    };
  }
  if (mapId === 'drag-sprint') {
    return {
      enabled: true,
      baseCash: 0,
      cashPerKm: 0,
      scoreMultiplier: 0,
      winBonus: 450,
      minDistanceM: 150,
      maxPayout: 10000,
      requireFinish: true,
    };
  }
  if (mapId === 'mountain' || mapId === 'swiss-alps') {
    return {
      enabled: false,
      baseCash: 0,
      cashPerKm: 80,
      scoreMultiplier: 0.02,
      winBonus: 0,
      minDistanceM: 120,
      maxPayout: 5000,
      requireFinish: false,
    };
  }
  return {
    enabled: true,
    baseCash: 40,
    cashPerKm: 80,
    scoreMultiplier: 0.02,
    winBonus: 0,
    minDistanceM: 120,
    maxPayout: 15000,
    requireFinish: false,
  };
}

export function createDefaultDevMapEarningsMap(): DevMapEarningsMap {
  const out: DevMapEarningsMap = {};
  for (const m of MAPS) {
    out[m.id] = createDefaultDevMapEarningRule(m.id);
  }
  return out;
}

export function normalizeDevMapEarningsMap(raw: unknown): DevMapEarningsMap {
  const out: DevMapEarningsMap = {};
  if (!raw || typeof raw !== 'object') return out;
  const clampNum = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const mapId = k as MapId;
    if (!VALID_DEV_MAP_IDS.has(mapId) || !val || typeof val !== 'object') continue;
    const def = createDefaultDevMapEarningRule(mapId);
    const r = val as Record<string, unknown>;
    out[mapId] = {
      enabled: r.enabled !== undefined ? Boolean(r.enabled) : def.enabled,
      baseCash: Math.round(clampNum(r.baseCash, 0, 100000, def.baseCash)),
      cashPerKm: Math.round(clampNum(r.cashPerKm, 0, 50000, def.cashPerKm)),
      scoreMultiplier: Number(clampNum(r.scoreMultiplier, 0, 5, def.scoreMultiplier).toFixed(4)),
      winBonus: Math.round(clampNum(r.winBonus, 0, 500000, def.winBonus)),
      minDistanceM: Math.round(clampNum(r.minDistanceM, 0, 50000, def.minDistanceM)),
      maxPayout: Math.round(clampNum(r.maxPayout, 0, 10000000, def.maxPayout)),
      requireFinish: r.requireFinish !== undefined ? Boolean(r.requireFinish) : def.requireFinish,
    };
  }
  return out;
}

const VALID_JOINT_KEYS: DevCharacterJointKey[] = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'shoulderL',
  'elbowL',
  'wristL',
  'shoulderR',
  'elbowR',
  'wristR',
  'hipL',
  'kneeL',
  'ankleL',
  'hipR',
  'kneeR',
  'ankleR',
];

const VALID_FINGERS: DevFingerBoneName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const VALID_CLOTHING_SLOTS = new Set<DevClothingSlot>([
  'top',
  'bottom',
  'helmet',
  'shoes',
  'gloves',
  'backpack',
  'accessory',
]);

export function createDefaultAutoRigJoints(): Record<DevCharacterJointKey, [number, number, number]> {
  return {
    hips: [0, 0.94, 0],
    spine: [0, 1.14, 0],
    chest: [0, 1.34, 0],
    neck: [0, 1.48, 0],
    head: [0, 1.62, 0],
    shoulderL: [-0.20, 1.40, 0],
    elbowL: [-0.36, 1.18, 0.04],
    wristL: [-0.46, 0.95, 0.08],
    shoulderR: [0.20, 1.40, 0],
    elbowR: [0.36, 1.18, 0.04],
    wristR: [0.46, 0.95, 0.08],
    hipL: [-0.11, 0.90, 0],
    kneeL: [-0.12, 0.49, 0.03],
    ankleL: [-0.12, 0.09, 0],
    hipR: [0.11, 0.90, 0],
    kneeR: [0.12, 0.49, 0.03],
    ankleR: [0.12, 0.09, 0],
  };
}

export function createDefaultAutoRigFingers(): DevFingerRigSpec[] {
  const fingers: DevFingerRigSpec[] = [];
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? -1 : 1;
    const wristX = sign * 0.46;
    const wristY = 0.95;
    const zOffsets: Record<DevFingerBoneName, number> = {
      thumb: -0.04,
      index: -0.025,
      middle: 0,
      ring: 0.022,
      pinky: 0.042,
    };
    const lengths: Record<DevFingerBoneName, number> = {
      thumb: 0.055,
      index: 0.075,
      middle: 0.082,
      ring: 0.075,
      pinky: 0.062,
    };
    for (const f of VALID_FINGERS) {
      const z = 0.08 + zOffsets[f];
      const baseY = wristY - (f === 'thumb' ? 0.02 : 0.055);
      const baseX = wristX + (f === 'thumb' ? -sign * 0.025 : 0);
      fingers.push({
        finger: f,
        side,
        basePos: [Number(baseX.toFixed(3)), Number(baseY.toFixed(3)), Number(z.toFixed(3))],
        tipPos: [Number(baseX.toFixed(3)), Number((baseY - lengths[f]).toFixed(3)), Number(z.toFixed(3))],
        curlDeg: f === 'thumb' ? 28 : 42,
        spreadDeg: f === 'thumb' ? 18 : 0,
      });
    }
  }
  return fingers;
}

export function normalizeDevClothingAttachment(raw: unknown, idx = 0): DevClothingAttachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : `cloth-${Date.now()}-${idx}`;
  const payloadData = typeof obj.payloadData === 'string' ? obj.payloadData.trim() : '';
  const payloadUrl = typeof obj.payloadUrl === 'string' ? obj.payloadUrl.trim().slice(0, 260) : '';
  if (!payloadData && !payloadUrl) return null;
  const format = obj.format === 'gltf' ? 'gltf' : obj.format === 'obj' ? 'obj' : 'glb';
  const slot = VALID_CLOTHING_SLOTS.has(obj.slot as DevClothingSlot)
    ? (obj.slot as DevClothingSlot)
    : 'top';
  const clampN = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Number(n.toFixed(4)))) : fb;
  };
  const vec3 = (arr: unknown, min: number, max: number, fb: [number, number, number]): [number, number, number] =>
    Array.isArray(arr) && arr.length >= 3
      ? [clampN(arr[0], min, max, fb[0]), clampN(arr[1], min, max, fb[1]), clampN(arr[2], min, max, fb[2])]
      : fb;
  return {
    id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 60) : `Clothing ${idx + 1}`,
    slot,
    format,
    payloadData,
    ...(payloadUrl ? { payloadUrl } : {}),
    offset: vec3(obj.offset, -2, 2, [0, 0, 0]),
    rotationDeg: vec3(obj.rotationDeg, -180, 180, [0, 0, 0]),
    scale: vec3(obj.scale, 0.05, 5, [1, 1, 1]),
    autoGroupWithCharacter: obj.autoGroupWithCharacter !== false,
    bindToBones: obj.bindToBones !== false,
    visible: obj.visible !== false,
  };
}

export function normalizeDevAutoRigCharacterSpec(raw: unknown): DevAutoRigCharacterSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const payloadData = typeof obj.payloadData === 'string' ? obj.payloadData.trim() : '';
  const payloadUrl = typeof obj.payloadUrl === 'string' ? obj.payloadUrl.trim().slice(0, 260) : '';
  if (!payloadData && !payloadUrl) return null;
  const format = obj.format === 'gltf' ? 'gltf' : obj.format === 'obj' ? 'obj' : 'glb';
  const defJoints = createDefaultAutoRigJoints();
  const rawJoints = obj.joints && typeof obj.joints === 'object' ? (obj.joints as Record<string, unknown>) : {};
  const clampN = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Number(n.toFixed(4)))) : fb;
  };
  const joints = { ...defJoints };
  for (const jk of VALID_JOINT_KEYS) {
    const arr = rawJoints[jk];
    if (Array.isArray(arr) && arr.length >= 3) {
      joints[jk] = [
        clampN(arr[0], -3, 3, defJoints[jk][0]),
        clampN(arr[1], -3, 3, defJoints[jk][1]),
        clampN(arr[2], -3, 3, defJoints[jk][2]),
      ];
    }
  }
  const defFingers = createDefaultAutoRigFingers();
  const rawFingers = Array.isArray(obj.fingers) ? obj.fingers : [];
  const fingers: DevFingerRigSpec[] = defFingers.map((df) => {
    const match = rawFingers.find(
      (rf): rf is Record<string, unknown> =>
        Boolean(rf && typeof rf === 'object' && (rf as Record<string, unknown>).finger === df.finger && (rf as Record<string, unknown>).side === df.side)
    );
    if (!match) return df;
    const bp = Array.isArray(match.basePos) && match.basePos.length >= 3 ? match.basePos : df.basePos;
    const tp = Array.isArray(match.tipPos) && match.tipPos.length >= 3 ? match.tipPos : df.tipPos;
    return {
      finger: df.finger,
      side: df.side,
      basePos: [clampN(bp[0], -3, 3, df.basePos[0]), clampN(bp[1], -3, 3, df.basePos[1]), clampN(bp[2], -3, 3, df.basePos[2])],
      tipPos: [clampN(tp[0], -3, 3, df.tipPos[0]), clampN(tp[1], -3, 3, df.tipPos[1]), clampN(tp[2], -3, 3, df.tipPos[2])],
      curlDeg: clampN(match.curlDeg, -30, 110, df.curlDeg),
      spreadDeg: clampN(match.spreadDeg, -45, 45, df.spreadDeg),
    };
  });
  const clothing: DevClothingAttachment[] = Array.isArray(obj.clothing)
    ? obj.clothing
        .map((c, idx) => normalizeDevClothingAttachment(c, idx))
        .filter((c): c is DevClothingAttachment => c !== null)
    : [];
  const nowIso = new Date().toISOString();
  const vec3 = (arr: unknown, min: number, max: number, fb: [number, number, number]): [number, number, number] =>
    Array.isArray(arr) && arr.length >= 3
      ? [clampN(arr[0], min, max, fb[0]), clampN(arr[1], min, max, fb[1]), clampN(arr[2], min, max, fb[2])]
      : fb;
  return {
    id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 60) : 'Custom Character',
    format,
    payloadData,
    ...(payloadUrl ? { payloadUrl } : {}),
    scale: clampN(obj.scale, 0.05, 10, 1),
    rootOffset: vec3(obj.rootOffset, -2, 2, [0, 0, 0]),
    rootRotationDeg: vec3(obj.rootRotationDeg, -180, 180, [0, 0, 0]),
    available: obj.available !== undefined ? Boolean(obj.available) : true,
    autoDetectedBones: Array.isArray(obj.autoDetectedBones)
      ? obj.autoDetectedBones.filter((b): b is string => typeof b === 'string').slice(0, 200)
      : [],
    joints,
    fingers,
    fingerCurlGrip: clampN(obj.fingerCurlGrip, 0, 1, 0.65),
    clothing,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

export function normalizeDevAutoRigCharactersList(raw: unknown): DevAutoRigCharacterSpec[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: DevAutoRigCharacterSpec[] = [];
  for (const item of raw) {
    const norm = normalizeDevAutoRigCharacterSpec(item);
    if (norm && !seen.has(norm.id)) {
      seen.add(norm.id);
      out.push(norm);
    }
  }
  return out;
}

export function createDefaultDevStudioState(nowIso = new Date().toISOString()): DevStudioState {
  const availability: Record<string, DevAudienceAvailability> = {};
  const pricing: Record<string, number> = {};
  for (const item of getSeedAvailabilityCatalog()) {
    availability[item.id] = {
      dev: item.availableForDev,
      players: item.availableForPlayers,
    };
    if (item.kind !== 'feature') {
      pricing[item.id] = normalizeCatalogPrice(item.price, 0);
    }
  }
  return {
    version: 3,
    availability,
    pricing,
    stockLimits: {},
    stockClaimed: {},
    customBikes: [],
    customWheelsets: [],
    customParts: [],
    stockBikeOverrides: {},
    mapHdris: {},
    mapStudioScenes: {},
    mapStudioMeshes: [],
    mapStudioTextures: [],
    customArtworks: [],
    autoRigCharacters: [],
    typography: createDefaultDevTypographyConfig(nowIso),
    mapEarnings: createDefaultDevMapEarningsMap(),
    sprintConfig: createDefaultDevSprintRigConfig(nowIso),
    mtbSprintConfig: createDefaultDevSprintRigConfig(nowIso),
    sprintConfigs: {},
    characterConfig: createDefaultDevCharacterRigConfig(nowIso),
    characterConfigs: {},
    cameraConfig: createDefaultDevCameraRigConfig(nowIso),
    bikeTunes: {},
    versionState: createInitialVersionState(nowIso),
    updatedAt: nowIso,
  };
}

export function buildEffectivePricingMap(state: {
  pricing?: Record<string, number>;
  customBikes?: DevCustomBikeSpec[];
  customWheelsets?: DevCustomWheelsetSpec[];
  customParts?: DevCustomPartSpec[];
  stockBikeOverrides?: Record<string, DevCustomBikeSpec>;
}): Record<string, number> {
  const pricing: Record<string, number> = {};
  for (const item of getSeedAvailabilityCatalog()) {
    if (item.kind !== 'feature') {
      pricing[item.id] = resolveCatalogItemPrice(state.pricing, item.id);
    }
  }
  for (const [stockId, ov] of Object.entries(state.stockBikeOverrides ?? {})) {
    const key = `bike:${stockId}`;
    pricing[key] = resolveCatalogItemPrice(state.pricing, key, ov?.price);
  }
  for (const bike of state.customBikes ?? []) {
    const key = `bike:dev:${bike.id}`;
    pricing[key] = resolveCatalogItemPrice(state.pricing, key, bike.price);
  }
  for (const ws of state.customWheelsets ?? []) {
    const key = getCustomWheelsetCatalogId(ws);
    pricing[key] = resolveCatalogItemPrice(state.pricing, key, ws.price);
  }
  for (const part of state.customParts ?? []) {
    const key = getCustomPartCatalogId(part);
    pricing[key] = resolveCatalogItemPrice(state.pricing, key, part.price);
  }
  if (state.pricing) {
    for (const [k, v] of Object.entries(state.pricing)) {
      if (!k.startsWith('feature:')) {
        pricing[k] = normalizeCatalogPrice(v, 0);
      }
    }
  }
  return pricing;
}

export function toPublicDevState(
  state: DevStudioState,
  viewerIsDev = false
): DevPublicState {
  const stockOverrides = state.stockBikeOverrides ?? {};
  const allCustomWheelsets = state.customWheelsets ?? [];
  const allCustomParts = state.customParts ?? [];
  const mapHdris = normalizeDevMapHdriMap(state.mapHdris);
  const pricing = buildEffectivePricingMap(state);
  const stockLimits = normalizeStockLimitsMap(state.stockLimits);
  const stockClaimed = normalizeStockClaimedMap(state.stockClaimed);
  const catalogItems = buildCatalogItems(
    state.availability,
    state.customBikes,
    stockOverrides,
    pricing,
    allCustomWheelsets,
    allCustomParts,
    stockLimits,
    stockClaimed
  );
  const availableCustomBikes = state.customBikes
    .filter((bike) =>
      isCatalogItemAvailableForUser(
        state.availability,
        `bike:dev:${bike.id}`,
        viewerIsDev,
        Boolean(bike.available)
      )
    )
    .map((bike) => ({
      ...bike,
      price: resolveCatalogItemPrice(pricing, `bike:dev:${bike.id}`, bike.price),
    }));
  const availableCustomWheelsets = allCustomWheelsets
    .filter((ws) =>
      isCatalogItemAvailableForUser(
        state.availability,
        getCustomWheelsetCatalogId(ws),
        viewerIsDev,
        Boolean(ws.available)
      )
    )
    .map((ws) => ({
      ...ws,
      price: resolveCatalogItemPrice(pricing, getCustomWheelsetCatalogId(ws), ws.price),
    }));
  const availableCustomParts = allCustomParts
    .filter((part) =>
      isCatalogItemAvailableForUser(
        state.availability,
        getCustomPartCatalogId(part),
        viewerIsDev,
        Boolean(part.available)
      )
    )
    .map((part) => ({
      ...part,
      price: resolveCatalogItemPrice(pricing, getCustomPartCatalogId(part), part.price),
    }));
  const syncedStockOverrides: Record<string, DevCustomBikeSpec> = {};
  for (const [k, ov] of Object.entries(stockOverrides)) {
    syncedStockOverrides[k] = {
      ...ov,
      price: resolveCatalogItemPrice(pricing, `bike:${k}`, ov.price),
    };
  }
  const normalizedAvail: Record<string, DevAudienceAvailability> = {};
  for (const [k, v] of Object.entries(state.availability)) {
    normalizedAvail[k] = normalizeAudienceAvailability(v, true);
  }
  const customArtworks = Array.isArray(state.customArtworks)
    ? state.customArtworks.map((a) => normalizeDevArtworkSpec(a)).filter((a): a is DevArtworkSpec => a !== null)
    : [];

  const mapStudioScenes: Partial<Record<MapId, MapStudioScene>> = {};
  if (state.mapStudioScenes && typeof state.mapStudioScenes === 'object') {
    for (const [k, rawScene] of Object.entries(state.mapStudioScenes)) {
      const mId = k as MapId;
      if (!VALID_DEV_MAP_IDS.has(mId)) continue;
      mapStudioScenes[mId] = normalizeMapStudioScene(rawScene, mId);
    }
  }
  const mapStudioMeshes: MapStudioMeshAsset[] = Array.isArray(state.mapStudioMeshes)
    ? state.mapStudioMeshes
    : [];
  const mapStudioTextures: MapStudioTextureAsset[] = Array.isArray(state.mapStudioTextures)
    ? state.mapStudioTextures
    : [];

  const autoRigCharacters = normalizeDevAutoRigCharactersList(state.autoRigCharacters);
  const typography = normalizeDevTypographyConfig(state.typography);
  const mapEarnings = {
    ...createDefaultDevMapEarningsMap(),
    ...normalizeDevMapEarningsMap(state.mapEarnings),
  };

  return {
    availability: normalizedAvail,
    pricing,
    stockLimits,
    stockClaimed,
    customBikes: availableCustomBikes,
    customWheelsets: availableCustomWheelsets,
    customParts: availableCustomParts,
    stockBikeOverrides: syncedStockOverrides,
    mapHdris,
    mapStudioScenes,
    mapStudioMeshes,
    mapStudioTextures,
    customArtworks,
    autoRigCharacters: viewerIsDev
      ? autoRigCharacters
      : autoRigCharacters.filter((c) => c.available !== false),
    typography,
    mapEarnings,
    sprintConfig: normalizeDevSprintRigConfig(state.sprintConfig),
    mtbSprintConfig: normalizeDevSprintRigConfig(state.mtbSprintConfig),
    sprintConfigs: normalizeDevSprintRigConfigsMap(state.sprintConfigs),
    characterConfig: normalizeDevCharacterRigConfig(state.characterConfig),
    characterConfigs: normalizeDevCharacterRigConfigsMap(state.characterConfigs),
    cameraConfig: normalizeDevCameraRigConfig(state.cameraConfig),
    bikeTunes: normalizeDevBikeTunesMap(state.bikeTunes),
    versionState: state.versionState,
    catalogItems,
    updatedAt: state.updatedAt,
  };
}

export function isCompatCategoryRestricted(
  devBike: Pick<DevCustomBikeSpec, 'compatibleParts'> | null | undefined,
  categoryKey: DevCompatibilityCategoryKey,
  defaultAllIds: readonly string[]
): boolean {
  if (!devBike) return false;
  const list = devBike.compatibleParts?.[categoryKey];
  if (!Array.isArray(list)) return false;
  if (list.length === 0) return true;
  if (HEX_COMPAT_KEYS.has(categoryKey)) {
    const allowedLow = new Set(list.map((v) => v.trim().toLowerCase()));
    return !defaultAllIds.every((id) => allowedLow.has(id.trim().toLowerCase()));
  }
  if (categoryKey === 'chainSlacks') {
    const allowedNums = list.map((v) => Number(v)).filter((n) => Number.isFinite(n));
    return !defaultAllIds.every((id) => {
      const target = Number(id);
      return allowedNums.some((n) => Math.abs(n - target) < 0.01);
    });
  }
  const allowedSet = new Set(list);
  return !defaultAllIds.every((id) => allowedSet.has(id));
}

export function getVisibleColorSwatchesForDevBike(
  palette: Array<{ name: string; hex: string }>,
  devBike: Pick<DevCustomBikeSpec, 'compatibleParts' | 'frameColor' | 'accentColor'> | null | undefined,
  categoryKey: 'frameColors' | 'accentColors' | 'cockpitColors' | 'chainColors'
): Array<{ name: string; hex: string }> {
  const defaultHexes = palette.map((p) => p.hex);
  const restricted = isCompatCategoryRestricted(devBike, categoryKey, defaultHexes);
  const allowed = devBike?.compatibleParts?.[categoryKey];
  if (Array.isArray(allowed) && allowed.length === 0) {
    return [];
  }
  if (!restricted || !Array.isArray(allowed)) {
    return palette;
  }
  const out: Array<{ name: string; hex: string }> = [];
  const seen = new Set<string>();
  for (const rawHex of allowed) {
    const clean = typeof rawHex === 'string' ? rawHex.trim() : '';
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    const preset = palette.find((p) => p.hex.toLowerCase() === low);
    out.push(preset ?? { name: clean.toUpperCase(), hex: clean });
  }
  return out;
}

export const DEV_DISABLE_STEM_KEY = 'disable:stem';
export const DEV_DISABLE_HANDLEBAR_KEY = 'disable:handlebar';

export function normalizeCustomFrameColorVariants(
  raw: unknown
): Array<{ name: string; hex: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ name: string; hex: string }> = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const hexRaw = typeof rec.hex === 'string' ? rec.hex.trim() : '';
    if (!/^#[0-9a-fA-F]{6}$/.test(hexRaw)) continue;
    const hex = hexRaw.toLowerCase();
    if (seen.has(hex)) continue;
    seen.add(hex);
    const nameRaw = typeof rec.name === 'string' ? rec.name.trim() : '';
    out.push({
      name: nameRaw ? nameRaw.slice(0, 40) : hexRaw.toUpperCase(),
      hex,
    });
  }
  return out;
}

export function isBikeStemDisabled(
  devBike: Pick<DevCustomBikeSpec, 'disableStem'> | null | undefined
): boolean {
  return Boolean(devBike?.disableStem);
}

export function isBikeHandlebarDisabled(
  devBike: Pick<DevCustomBikeSpec, 'disableHandlebar'> | null | undefined
): boolean {
  return Boolean(devBike?.disableHandlebar);
}

export function isBikeFinishDisabled(
  devBike: Pick<DevCustomBikeSpec, 'disableFinish'> | null | undefined
): boolean {
  return Boolean(devBike?.disableFinish);
}

export function isBikeFrameColorsDisabled(
  devBike: Pick<DevCustomBikeSpec, 'disableFrameColors'> | null | undefined
): boolean {
  return Boolean(devBike?.disableFrameColors);
}

export function getEffectiveFrameSwatchesForDevBike(
  basePalette: Array<{ name: string; hex: string }>,
  devBike:
    | Pick<
        DevCustomBikeSpec,
        'compatibleParts' | 'frameColor' | 'accentColor' | 'disableFrameColors' | 'customFrameColorVariants'
      >
    | null
    | undefined
): Array<{ name: string; hex: string }> {
  if (devBike?.disableFrameColors) return [];
  const customVars = normalizeCustomFrameColorVariants(devBike?.customFrameColorVariants);
  const mergedPalette: Array<{ name: string; hex: string }> = [];
  const seen = new Set<string>();
  for (const cv of customVars) {
    const low = cv.hex.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    mergedPalette.push({ name: cv.name, hex: cv.hex });
  }
  for (const bp of basePalette) {
    const low = bp.hex.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    mergedPalette.push(bp);
  }
  const baseAllowed = getVisibleColorSwatchesForDevBike(mergedPalette, devBike, 'frameColors');
  // Preserve custom variant labels even if matched inside getVisibleColorSwatchesForDevBike
  return baseAllowed.map((sw) => {
    const customMatch = customVars.find((v) => v.hex.toLowerCase() === sw.hex.toLowerCase());
    return customMatch ? { name: customMatch.name, hex: sw.hex } : sw;
  });
}

export function getDevBikeEffectiveDeletedParts(
  devBike: Pick<DevCustomBikeSpec, 'deletedParts' | 'disableStem' | 'disableHandlebar'> | null | undefined
): string[] {
  const base = Array.isArray(devBike?.deletedParts) ? devBike.deletedParts : [];
  const needStem = Boolean(devBike?.disableStem) && !base.includes(DEV_DISABLE_STEM_KEY);
  const needBar = Boolean(devBike?.disableHandlebar) && !base.includes(DEV_DISABLE_HANDLEBAR_KEY);
  if (!needStem && !needBar) return base;
  const out = [...base];
  if (needStem) out.push(DEV_DISABLE_STEM_KEY);
  if (needBar) out.push(DEV_DISABLE_HANDLEBAR_KEY);
  return out;
}

export function isPartCompatibleWithDevBike(
  devBike: DevCustomBikeSpec | null | undefined,
  categoryKey: DevCompatibilityCategoryKey,
  partId: string
): boolean {
  if (!devBike) return true;
  if (categoryKey === 'stems' && isBikeStemDisabled(devBike)) return false;
  if (categoryKey === 'handlebars' && isBikeHandlebarDisabled(devBike)) return false;
  const list = devBike.compatibleParts?.[categoryKey];
  if (!Array.isArray(list)) return true;
  if (list.length === 0) return false;
  if (HEX_COMPAT_KEYS.has(categoryKey)) {
    const defaultHexes =
      categoryKey === 'frameColors'
        ? FRAME_PALETTE.map((c) => c.hex)
        : categoryKey === 'accentColors'
        ? ACCENT_PALETTE.map((c) => c.hex)
        : categoryKey === 'cockpitColors'
        ? COCKPIT_OBJ_PALETTE.map((c) => c.hex)
        : CHAIN_PALETTE.map((c) => c.hex);
    if (!isCompatCategoryRestricted(devBike, categoryKey, defaultHexes)) return true;
    const targetLow = partId.trim().toLowerCase();
    return list.some((entry) => entry.trim().toLowerCase() === targetLow);
  }
  if (categoryKey === 'chainSlacks') {
    const target = Number(partId);
    if (!Number.isFinite(target)) return false;
    return list.some((entry) => {
      const n = Number(entry);
      return Number.isFinite(n) && Math.abs(n - target) < 0.01;
    });
  }
  if (list.includes(partId)) return true;
  if (partId.startsWith('custom:')) {
    const stockCount =
      categoryKey === 'wheelsets'
        ? devBike.chassis === 'mtb'
          ? MTB_WHEELSETS.length
          : WHEELSETS.length
        : categoryKey === 'cranksets'
        ? devBike.chassis === 'mtb'
          ? MTB_CRANKSETS.length
          : CRANKSETS.length
        : categoryKey === 'handlebars'
        ? devBike.chassis === 'mtb'
          ? MTB_HANDLEBARS.length
          : HANDLEBARS.length
        : categoryKey === 'stems'
        ? STEMS.length
        : categoryKey === 'forks'
        ? devBike.chassis === 'mtb'
          ? MTB_FORKS.length
          : 1
        : categoryKey === 'pedals'
        ? PEDAL_STYLES.length
        : 0;
    if (list.length >= stockCount) return true;
  }
  return false;
}

export function clampBikeConfigToDevCompatibility(
  cfg: BikeConfig,
  devBike: DevCustomBikeSpec | null | undefined
): BikeConfig {
  if (!devBike?.compatibleParts) return cfg;
  const pickCompatible = (
    key: DevCompatibilityCategoryKey,
    currentVal: string,
    fallbackList: string[]
  ): string => {
    if (
      (key === 'stems' && isBikeStemDisabled(devBike)) ||
      (key === 'handlebars' && isBikeHandlebarDisabled(devBike))
    ) {
      return currentVal;
    }
    const allowed = devBike.compatibleParts?.[key];
    if (!allowed || allowed.length === 0) return currentVal;
    if (isPartCompatibleWithDevBike(devBike, key, currentVal)) return currentVal;
    const validFallback = fallbackList.find((id) => allowed.includes(id));
    return validFallback ?? allowed[0] ?? currentVal;
  };

  let next = cfg;
  const updateField = <K extends keyof BikeConfig>(k: K, v: BikeConfig[K]) => {
    if (next === cfg) next = { ...cfg };
    next[k] = v;
  };

  // Frame colors
  const frameRestricted = isCompatCategoryRestricted(
    devBike,
    'frameColors',
    FRAME_PALETTE.map((c) => c.hex)
  );
  if (frameRestricted) {
    const allowedFrameColors = devBike.compatibleParts.frameColors ?? [];
    if (
      allowedFrameColors.length > 0 &&
      !isPartCompatibleWithDevBike(devBike, 'frameColors', next.frameColor)
    ) {
      const preferred =
        isPartCompatibleWithDevBike(devBike, 'frameColors', devBike.frameColor)
          ? devBike.frameColor
          : allowedFrameColors[0];
      updateField('frameColor', preferred);
    }
  }

  // Tsunami colorways (fixie GLB)
  if (next.category === 'fixie' && next.frameset === 'tsunami-snm100') {
    const allowedCws = devBike.compatibleParts.tsunamiColorways;
    if (
      Array.isArray(allowedCws) &&
      allowedCws.length > 0 &&
      !isPartCompatibleWithDevBike(devBike, 'tsunamiColorways', next.tsunamiColorway)
    ) {
      const nextCwId = pickCompatible(
        'tsunamiColorways',
        next.tsunamiColorway,
        TSUNAMI_COLORWAYS.map((c) => c.id)
      ) as BikeConfig['tsunamiColorway'];
      updateField('tsunamiColorway', nextCwId);
      const cwObj = TSUNAMI_COLORWAYS.find((c) => c.id === nextCwId);
      if (cwObj && !frameRestricted) {
        updateField('frameColor', cwObj.hex);
      }
    }
  }

  // MTB paint mode (Factory Fade vs Custom Paint)
  if (next.category === 'mtb') {
    const allowedPaintModes = devBike.compatibleParts.mtbPaintModes;
    if (Array.isArray(allowedPaintModes) && allowedPaintModes.length > 0) {
      const curMode = next.mtbCustomPaint ? 'custom' : 'fade';
      if (!allowedPaintModes.includes(curMode)) {
        updateField('mtbCustomPaint', allowedPaintModes.includes('custom'));
      }
    }
  }

  // Accent colors
  if (isCompatCategoryRestricted(devBike, 'accentColors', ACCENT_PALETTE.map((c) => c.hex))) {
    const allowedAccents = devBike.compatibleParts.accentColors ?? [];
    if (
      allowedAccents.length > 0 &&
      !isPartCompatibleWithDevBike(devBike, 'accentColors', next.accentColor)
    ) {
      const preferred = isPartCompatibleWithDevBike(devBike, 'accentColors', devBike.accentColor)
        ? devBike.accentColor
        : allowedAccents[0];
      updateField('accentColor', preferred);
    }
  }

  // Cockpit (handlebar + stem) colors
  if (
    isCompatCategoryRestricted(
      devBike,
      'cockpitColors',
      COCKPIT_OBJ_PALETTE.map((c) => c.hex)
    )
  ) {
    const allowedCockpit = devBike.compatibleParts.cockpitColors ?? [];
    if (allowedCockpit.length > 0) {
      if (!isPartCompatibleWithDevBike(devBike, 'cockpitColors', next.handlebarColor)) {
        updateField('handlebarColor', allowedCockpit[0]);
      }
      if (!isPartCompatibleWithDevBike(devBike, 'cockpitColors', next.stemColor)) {
        updateField('stemColor', allowedCockpit[0]);
      }
    }
  }

  // Chain color & style
  if (isCompatCategoryRestricted(devBike, 'chainColors', CHAIN_PALETTE.map((c) => c.hex))) {
    const allowedChainColors = devBike.compatibleParts.chainColors ?? [];
    if (
      allowedChainColors.length > 0 &&
      !isPartCompatibleWithDevBike(devBike, 'chainColors', next.chainColor)
    ) {
      updateField('chainColor', allowedChainColors[0]);
    }
  }
  const allowedChainStyles = devBike.compatibleParts.chainStyles;
  if (
    Array.isArray(allowedChainStyles) &&
    allowedChainStyles.length > 0 &&
    !allowedChainStyles.includes(next.chainStyle ?? 'standard')
  ) {
    updateField(
      'chainStyle',
      (allowedChainStyles[0] === 'olive' ? 'olive' : 'standard') as BikeConfig['chainStyle']
    );
  }

  // Chain slack
  if (
    isCompatCategoryRestricted(
      devBike,
      'chainSlacks',
      CHAIN_SLACK_COMPAT_OPTIONS.map((s) => s.id)
    )
  ) {
    const allowedNums = (devBike.compatibleParts.chainSlacks ?? [])
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 1);
    if (allowedNums.length > 0) {
      const curSlack = Number(next.chainSlack ?? 0);
      const exactMatch = allowedNums.some((n) => Math.abs(n - curSlack) < 0.01);
      if (!exactMatch) {
        let best = allowedNums[0];
        let bestDist = Math.abs(best - curSlack);
        for (let i = 1; i < allowedNums.length; i++) {
          const d = Math.abs(allowedNums[i] - curSlack);
          if (d < bestDist) {
            best = allowedNums[i];
            bestDist = d;
          }
        }
        updateField('chainSlack', best);
      }
    }
  }

  return next;
}

/**
 * Applies a Dev Studio modeled bike (custom prototype OR modified stock in-game bike)
 * onto a player's BikeConfig cleanly:
 * - Sets chassis (`fixie` or `mtb`), `devBikeId` (null for stock overrides), paint/color,
 *   and baked `fitment` transforms so players don't have to align anything manually.
 * - Clamps any currently equipped incompatible parts and customization options to compatible values.
 */
export function applyDevBikeToBikeConfig(
  current: BikeConfig,
  devBike: DevCustomBikeSpec,
  options?: { preserveColor?: boolean }
): BikeConfig {
  const pickCompatible = (
    key: DevCompatibilityCategoryKey,
    currentVal: string,
    fallbackList: string[]
  ): string => {
    if (
      (key === 'stems' && isBikeStemDisabled(devBike)) ||
      (key === 'handlebars' && isBikeHandlebarDisabled(devBike))
    ) {
      return currentVal;
    }
    const allowed = devBike.compatibleParts?.[key];
    if (!allowed || allowed.length === 0) return currentVal;
    if (isPartCompatibleWithDevBike(devBike, key, currentVal)) return currentVal;
    const validFallback = fallbackList.find((id) => allowed.includes(id));
    return validFallback ?? allowed[0] ?? currentVal;
  };

  const baseFit: FitmentConfig = {
    ...DEFAULT_FITMENT,
    ...(devBike.chassis === 'mtb' ? DEFAULT_ELVES_NANDOR_FITMENT : DEFAULT_TSUNAMI_FITMENT),
    ...devBike.fitment,
  };
  const nextDevBikeId = devBike.isStockOverride ? null : devBike.id;

  if (devBike.chassis === 'mtb') {
    const validMtbFrame = ALL_MTB_FRAMESETS.some((f) => f.id === devBike.baseFramesetId)
      ? (devBike.baseFramesetId as BikeConfig['mtbFrameset'])
      : 'elves-nandor';
    return clampBikeConfigToDevCompatibility(
      {
        ...current,
        category: 'mtb',
        devBikeId: nextDevBikeId,
        mtbFrameset: validMtbFrame,
        frameColor: options?.preserveColor ? current.frameColor : devBike.frameColor,
        accentColor: options?.preserveColor ? current.accentColor : devBike.accentColor,
        mtbFork: pickCompatible('forks', current.mtbFork, MTB_FORKS.map((f) => f.id)) as BikeConfig['mtbFork'],
        mtbWheelset: pickCompatible('wheelsets', current.mtbWheelset, MTB_WHEELSETS.map((w) => w.id)) as BikeConfig['mtbWheelset'],
        mtbWheelSize: pickCompatible('wheelSizes', current.mtbWheelSize, MTB_WHEEL_SIZES.map((s) => s.id)) as BikeConfig['mtbWheelSize'],
        mtbCrankset: pickCompatible('cranksets', current.mtbCrankset, MTB_CRANKSETS.map((c) => c.id)) as BikeConfig['mtbCrankset'],
        mtbHandlebar: pickCompatible('handlebars', current.mtbHandlebar, MTB_HANDLEBARS.map((h) => h.id)) as BikeConfig['mtbHandlebar'],
        stem: pickCompatible('stems', current.stem, STEMS.map((s) => s.id)) as BikeConfig['stem'],
        pedalStyle: pickCompatible('pedals', current.pedalStyle, PEDAL_STYLES.map((p) => p.id)) as BikeConfig['pedalStyle'],
        tireStyle: pickCompatible('tireStyles', current.tireStyle, TIRE_STYLES.map((t) => t.id)) as BikeConfig['tireStyle'],
        fitment: baseFit,
      },
      devBike
    );
  }

  return clampBikeConfigToDevCompatibility(
    {
      ...current,
      category: 'fixie',
      devBikeId: nextDevBikeId,
      frameset: devBike.baseFramesetId === 'custom' ? 'custom' : 'tsunami-snm100',
      frameColor: options?.preserveColor ? current.frameColor : devBike.frameColor,
      accentColor: options?.preserveColor ? current.accentColor : devBike.accentColor,
      fixieFork: pickCompatible('forks', current.fixieFork ?? 'stock', ['stock']) as BikeConfig['fixieFork'],
      wheelset: pickCompatible('wheelsets', current.wheelset, WHEELSETS.map((w) => w.id)) as BikeConfig['wheelset'],
      crankset: pickCompatible('cranksets', current.crankset, CRANKSETS.map((c) => c.id)) as BikeConfig['crankset'],
      handlebar: pickCompatible('handlebars', current.handlebar, HANDLEBARS.map((h) => h.id)) as BikeConfig['handlebar'],
      stem: pickCompatible('stems', current.stem, STEMS.map((s) => s.id)) as BikeConfig['stem'],
      pedalStyle: pickCompatible('pedals', current.pedalStyle, PEDAL_STYLES.map((p) => p.id)) as BikeConfig['pedalStyle'],
      gearRatioId: pickCompatible('gearRatios', current.gearRatioId, GEAR_RATIOS.map((g) => g.id)),
      tireStyle: pickCompatible('tireStyles', current.tireStyle, TIRE_STYLES.map((t) => t.id)) as BikeConfig['tireStyle'],
      fitment: baseFit,
    },
    devBike
  );
}

export type ActiveVariantPartConfig = Pick<
  BikeConfig,
  | 'wheelset'
  | 'crankset'
  | 'handlebar'
  | 'stem'
  | 'pedalStyle'
  | 'fixieFork'
  | 'mtbFork'
  | 'mtbWheelset'
  | 'mtbWheelSize'
  | 'mtbCrankset'
  | 'mtbHandlebar'
> & {
  customPartIds?: BikeConfig['customPartIds'];
};

export function normalizeVariantRuleKey(rawKey: string): string {
  const tokens = rawKey
    .split('+')
    .map((t) => t.trim().slice(0, 100))
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return '';
  if (tokens.length === 1) return tokens[0].slice(0, 220);
  return Array.from(new Set(tokens))
    .sort((a, b) => a.localeCompare(b))
    .join('+')
    .slice(0, 220);
}

export function buildCompoundVariantKey(
  ...tokens: Array<string | null | undefined>
): string | null {
  const clean = tokens
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .flatMap((t) => t.split('+'))
    .map((t) => t.trim().slice(0, 100))
    .filter((t) => t.length > 0);
  if (clean.length === 0) return null;
  const normalized = Array.from(new Set(clean))
    .sort((a, b) => a.localeCompare(b))
    .join('+')
    .slice(0, 220);
  return normalized || null;
}

export function getVariantRuleSpecificity(
  ruleKey: string,
  activeSet: Set<string>
): number {
  const tokens = ruleKey
    .split('+')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return 0;
  for (const token of tokens) {
    if (!activeSet.has(token)) return 0;
  }
  return tokens.length;
}

export function getVariantKeysForConfig(
  chassis: BikeCategory,
  cfg: ActiveVariantPartConfig
): string[] {
  const keys =
    chassis === 'mtb'
      ? [
          `mtbFork:${cfg.mtbFork}`,
          `mtbWheelset:${cfg.mtbWheelset}`,
          `mtbWheelSize:${cfg.mtbWheelSize}`,
          `mtbCrankset:${cfg.mtbCrankset}`,
          `mtbHandlebar:${cfg.mtbHandlebar}`,
          `stem:${cfg.stem}`,
          `pedalStyle:${cfg.pedalStyle}`,
        ]
      : [
          `fixieFork:${cfg.fixieFork ?? 'stock'}`,
          `wheelset:${cfg.wheelset}`,
          `crankset:${cfg.crankset}`,
          `handlebar:${cfg.handlebar}`,
          `stem:${cfg.stem}`,
          `pedalStyle:${cfg.pedalStyle}`,
        ];
  if (cfg.customPartIds) {
    for (const [slotKey, partId] of Object.entries(cfg.customPartIds)) {
      if (partId) {
        keys.push(`customPart:${slotKey}:${partId}`);
      }
    }
  }
  return keys;
}

export function getPrimaryVariantKeyForSlot(
  chassis: BikeCategory,
  slot: DevImportedPartSlot,
  cfg: ActiveVariantPartConfig
): string | null {
  if (slot === 'pedals' || slot === 'leftPedal' || slot === 'rightPedal') {
    return `pedalStyle:${cfg.pedalStyle}`;
  }
  if (chassis === 'mtb') {
    switch (slot) {
      case 'fork':
        return `mtbFork:${cfg.mtbFork}`;
      case 'frontWheel':
      case 'rearWheel':
        return `mtbWheelset:${cfg.mtbWheelset}`;
      case 'crankset':
        return `mtbCrankset:${cfg.mtbCrankset}`;
      case 'handlebar':
      case 'leftBrakeLever':
      case 'rightBrakeLever':
      case 'shifter':
        return `mtbHandlebar:${cfg.mtbHandlebar}`;
      case 'stem':
        return `stem:${cfg.stem}`;
      default:
        return cfg.customPartIds?.[slot] ? `customPart:${slot}:${cfg.customPartIds[slot]}` : null;
    }
  }
  switch (slot) {
    case 'fork':
      return `fixieFork:${cfg.fixieFork ?? 'stock'}`;
    case 'frontWheel':
    case 'rearWheel':
      return `wheelset:${cfg.wheelset}`;
    case 'crankset':
      return `crankset:${cfg.crankset}`;
    case 'handlebar':
      return `handlebar:${cfg.handlebar}`;
    case 'stem':
      return `stem:${cfg.stem}`;
    default:
      return cfg.customPartIds?.[slot] ? `customPart:${slot}:${cfg.customPartIds[slot]}` : null;
  }
}

export function composeDevTransforms(
  base: DevTransform3D | undefined,
  delta: DevTransform3D | undefined
): DevTransform3D {
  if (!base && !delta) return createIdentityDevTransform();
  if (!delta) return normalizeDevTransform(base);
  if (!base) return normalizeDevTransform(delta);
  return {
    pos: [
      Number((base.pos[0] + delta.pos[0]).toFixed(4)),
      Number((base.pos[1] + delta.pos[1]).toFixed(4)),
      Number((base.pos[2] + delta.pos[2]).toFixed(4)),
    ],
    rot: [
      Number((base.rot[0] + delta.rot[0]).toFixed(2)),
      Number((base.rot[1] + delta.rot[1]).toFixed(2)),
      Number((base.rot[2] + delta.rot[2]).toFixed(2)),
    ],
    scale: [
      Math.max(0.05, Number((base.scale[0] * delta.scale[0]).toFixed(4))),
      Math.max(0.05, Number((base.scale[1] * delta.scale[1]).toFixed(4))),
      Math.max(0.05, Number((base.scale[2] * delta.scale[2]).toFixed(4))),
    ],
  };
}

/**
 * Resolves effective per-slot transform overrides for a Dev Studio bike (or stock override)
 * paired with the currently equipped in-game part selections (fork, bar, wheelset, wheelSize,
 * crankset, stem, pedals) — including compound conditional rules like
 * "if stem is X AND handlebar is Y -> handlebar transform" applied in ascending specificity.
 */
export function resolveDevBikeSlotTransforms(
  devBike: Pick<DevCustomBikeSpec, 'chassis' | 'partTransforms' | 'variantTransforms'> | null | undefined,
  cfg: ActiveVariantPartConfig
): Partial<Record<DevImportedPartSlot, DevTransform3D>> {
  if (!devBike) return {};
  const result: Partial<Record<DevImportedPartSlot, DevTransform3D>> = {};
  if (devBike.partTransforms) {
    for (const [slotKey, tx] of Object.entries(devBike.partTransforms)) {
      if (tx) {
        result[slotKey as DevImportedPartSlot] = normalizeDevTransform(tx);
      }
    }
  }
  const vMap = devBike.variantTransforms;
  if (vMap) {
    const activeSet = new Set(getVariantKeysForConfig(devBike.chassis, cfg));
    const matches: Array<{
      key: string;
      specificity: number;
      slotOverrides: Partial<Record<DevImportedPartSlot, DevTransform3D>>;
    }> = [];
    for (const [rawKey, slotOverrides] of Object.entries(vMap)) {
      if (!slotOverrides) continue;
      const specificity = getVariantRuleSpecificity(rawKey, activeSet);
      if (specificity > 0) {
        matches.push({ key: rawKey, specificity, slotOverrides });
      }
    }
    matches.sort((a, b) => a.specificity - b.specificity || a.key.localeCompare(b.key));
    for (const match of matches) {
      for (const [slotKey, tx] of Object.entries(match.slotOverrides)) {
        if (!tx) continue;
        const slot = slotKey as DevImportedPartSlot;
        result[slot] = composeDevTransforms(result[slot], tx);
      }
    }
  }
  return result;
}

export const HANDLEBAR_POSE_TYPES: ReadonlyArray<{
  id: 'dropbar' | 'bullhorn' | 'straight';
  label: string;
  shortLabel: string;
}> = [
  { id: 'dropbar', label: 'Dropbar', shortLabel: 'Drop' },
  { id: 'bullhorn', label: 'Bullhorn', shortLabel: 'Bullhorn' },
  { id: 'straight', label: 'Straight Bar', shortLabel: 'Straight' },
];

export function isHandlebarPoseType(v: unknown): v is 'dropbar' | 'bullhorn' | 'straight' {
  return v === 'dropbar' || v === 'bullhorn' || v === 'straight';
}

/**
 * Classifies an equipped handlebar (stock, MTB, or custom) into one of the three
 * rider/sprint pose profiles: 'dropbar', 'bullhorn', or 'straight'.
 */
export function classifyHandlebarPoseType(input: {
  category?: BikeCategory | null;
  handlebar?: string | null;
  mtbHandlebar?: string | null;
  customName?: string | null;
}): 'dropbar' | 'bullhorn' | 'straight' {
  const isMtb = input.category === 'mtb';
  const rawId = String((isMtb ? input.mtbHandlebar : input.handlebar) ?? '').toLowerCase();
  const rawName = String(input.customName ?? '').toLowerCase();
  const combined = `${rawId} ${rawName}`.trim();

  if (combined.includes('bullhorn') || combined.includes('pursuit')) {
    return 'bullhorn';
  }
  if (
    combined.includes('straight') ||
    combined.includes('flatbar') ||
    combined.includes('flat-bar') ||
    combined.includes('flat bar') ||
    combined.includes('riser') ||
    combined.includes('mtb-bar') ||
    combined.includes('widebar') ||
    combined.includes('wide bar')
  ) {
    return 'straight';
  }
  if (
    combined.includes('drop') ||
    combined.includes('ttbar') ||
    combined.includes('aero') ||
    combined.includes('skat')
  ) {
    return 'dropbar';
  }
  return isMtb ? 'straight' : 'dropbar';
}

export function makeHandlebarPoseRigKey(
  baseFrameKey: string,
  barType: 'dropbar' | 'bullhorn' | 'straight'
): string {
  const cleanBase = (baseFrameKey || DEV_CHARACTER_DEFAULT_FRAME_KEY).trim();
  return `${cleanBase}::bar:${barType}`;
}

export function hasCustomSprintRigForFrameAndBar(
  frameKey: string,
  barType: 'dropbar' | 'bullhorn' | 'straight',
  byBike?: Record<string, DevSprintRigConfig> | null
): boolean {
  if (!byBike) return false;
  const typedKey = makeHandlebarPoseRigKey(frameKey, barType);
  return Object.prototype.hasOwnProperty.call(byBike, typedKey) && Boolean(byBike[typedKey]);
}

export function resolveSprintRigConfigForFrameAndBar(
  frameKey: string | null | undefined,
  barType: 'dropbar' | 'bullhorn' | 'straight',
  chassis: BikeCategory = 'fixie',
  fixieFallback?: DevSprintRigConfig | null,
  mtbFallback?: DevSprintRigConfig | null,
  byBike?: Record<string, DevSprintRigConfig> | null
): DevSprintRigConfig {
  const cleanFrame = frameKey && frameKey.trim() ? frameKey.trim() : DEV_SPRINT_DEFAULT_FRAME_KEY;
  if (byBike) {
    const exactTypedKey = makeHandlebarPoseRigKey(cleanFrame, barType);
    if (
      Object.prototype.hasOwnProperty.call(byBike, exactTypedKey) &&
      byBike[exactTypedKey]
    ) {
      return normalizeDevSprintRigConfig(byBike[exactTypedKey]);
    }
    const defaultTypedKey = makeHandlebarPoseRigKey(DEV_SPRINT_DEFAULT_FRAME_KEY, barType);
    if (
      cleanFrame !== DEV_SPRINT_DEFAULT_FRAME_KEY &&
      Object.prototype.hasOwnProperty.call(byBike, defaultTypedKey) &&
      byBike[defaultTypedKey]
    ) {
      return normalizeDevSprintRigConfig(byBike[defaultTypedKey]);
    }
  }
  return resolveSprintRigConfigForFrame(cleanFrame, chassis, fixieFallback, mtbFallback, byBike);
}

export function hasCustomCharacterRigForFrameAndBar(
  frameKey: string,
  barType: 'dropbar' | 'bullhorn' | 'straight',
  byBike?: Record<string, DevCharacterRigConfig> | null
): boolean {
  if (!byBike) return false;
  const typedKey = makeHandlebarPoseRigKey(frameKey, barType);
  return Object.prototype.hasOwnProperty.call(byBike, typedKey) && Boolean(byBike[typedKey]);
}

export function resolveCharacterRigConfigForFrameAndBar(
  frameKey: string | null | undefined,
  barType: 'dropbar' | 'bullhorn' | 'straight',
  fallback?: DevCharacterRigConfig | null,
  byBike?: Record<string, DevCharacterRigConfig> | null
): DevCharacterRigConfig {
  const cleanFrame =
    frameKey && frameKey.trim() ? frameKey.trim() : DEV_CHARACTER_DEFAULT_FRAME_KEY;
  if (byBike) {
    const exactTypedKey = makeHandlebarPoseRigKey(cleanFrame, barType);
    if (
      Object.prototype.hasOwnProperty.call(byBike, exactTypedKey) &&
      byBike[exactTypedKey]
    ) {
      return normalizeDevCharacterRigConfig(byBike[exactTypedKey]);
    }
    const defaultTypedKey = makeHandlebarPoseRigKey(DEV_CHARACTER_DEFAULT_FRAME_KEY, barType);
    if (
      cleanFrame !== DEV_CHARACTER_DEFAULT_FRAME_KEY &&
      Object.prototype.hasOwnProperty.call(byBike, defaultTypedKey) &&
      byBike[defaultTypedKey]
    ) {
      return normalizeDevCharacterRigConfig(byBike[defaultTypedKey]);
    }
  }
  return resolveCharacterRigConfigForFrame(cleanFrame, fallback, byBike);
}



