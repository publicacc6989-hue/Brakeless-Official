import {
  ALL_MTB_FRAMESETS,
  type BikeCategory,
  type BikeConfig,
  CRANKSETS,
  DEFAULT_BIKE_CONFIG,
  DEFAULT_FITMENT,
  DEFAULT_FIXIE_STOCK_CONFIG,
  DEFAULT_MTB_STOCK_CONFIG,
  DEFAULT_RIDER_CUSTOMIZATION,
  type FitmentConfig,
  FRAMESETS,
  GEAR_RATIOS,
  HANDLEBARS,
  HELMET_STYLES,
  JERSEY_DESIGNS,
  MTB_CHAINRING_TEETH,
  MTB_CRANKSETS,
  MTB_FORKS,
  MTB_FRAMESETS,
  MTB_HANDLEBARS,
  MTB_WHEELSETS,
  MTB_WHEEL_SIZES,
  PEDAL_STYLES,
  type RiderCustomization,
  SHADES_STYLES,
  STEMS,
  TIRE_STYLES,
  TSUNAMI_COLORWAYS,
  WHEELSETS,
  getCharacterVariantFeatureId,
  normalizeCharacterVariantId,
} from './types.ts';
import type { DevCustomPartSpec } from './devStudioTypes.ts';
import { clampBikeConfigToDevCompatibility, getCustomPartCatalogId } from './devStudioMath.ts';
import { clampMaxSteerAngleDeg } from './rideMath.ts';
import { triggerProtectedDownload } from './fullscreen.ts';
import { areMtbHubConfigsEqual, normalizeMtbHubConfig } from './hubSound.ts';

export const STORAGE_SAVED_BUILDS_KEY = 'apex_fixed_saved_builds_v1';
export const STORAGE_CATEGORY_BUILDS_KEY = 'apex_fixed_category_builds_v1';
export const STORAGE_STOCK_MIGRATION_V2 = 'apex_fixed_stock_migrated_v2';
export const MAX_BUILD_NAME_LENGTH = 36;

export interface CategoryBikeBuilds {
  fixie: BikeConfig;
  mtb: BikeConfig;
}

export interface SavedBikeBuild {
  id: string;
  name: string;
  category: BikeCategory;
  config: BikeConfig;
  createdAt: number;
  updatedAt: number;
}

export function normalizeBikeConfig(raw?: Partial<BikeConfig> | null): BikeConfig {
  const input = raw ?? {};
  const rawFrameset = typeof input.frameset === 'string' ? input.frameset : '';
  const frameset =
    rawFrameset === 'custom' || FRAMESETS.some((f) => f.id === rawFrameset)
      ? (rawFrameset as BikeConfig['frameset'])
      : DEFAULT_BIKE_CONFIG.frameset;
  const rawWheelset = typeof input.wheelset === 'string' ? input.wheelset.trim() : '';
  const wheelset =
    (rawWheelset.startsWith('custom:') && rawWheelset.length > 7) ||
    WHEELSETS.some((w) => w.id === rawWheelset)
      ? (rawWheelset as BikeConfig['wheelset'])
      : DEFAULT_BIKE_CONFIG.wheelset;
  const isCustomToken = (val: unknown): val is `custom:${string}` =>
    typeof val === 'string' && val.trim().startsWith('custom:') && val.trim().length > 7;
  const rawCrank = typeof input.crankset === 'string' ? input.crankset.trim() : '';
  const crankset =
    isCustomToken(rawCrank) || CRANKSETS.some((c) => c.id === rawCrank)
      ? (rawCrank as BikeConfig['crankset'])
      : DEFAULT_BIKE_CONFIG.crankset;
  const handlebarMap: Record<string, BikeConfig['handlebar']> = {
    'track-drops': 'dropbar-2-velobike-skat',
    'pista-deep-sprint': 'dropbar-2-velobike-skat',
    'keirin-drop-tops': 'dropbar-2-velobike-skat',
    'ergo-drop-hooks': 'dropbar-2-velobike-skat',
    'velobike-bunch': 'dropbar-2-velobike-skat',
    'compact-road-drops': 'dropbar-1',
    'crit-compact-hoods': 'dropbar-1',
    'carbon-aero-track': 'dropbar-1',
    'integrated-wing-hoods': 'dropbar-1',
    'gravel-flare-drops': 'dropbar-1',
    'pursuit-bullhorn': 'bullhorn-1',
    'aero-pursuit-horns': 'bullhorn-1',
    'urban-wide-risers': 'bullhorn-1',
    'street-flat-drag': 'bullhorn-1',
    'nitto-moustache': 'bullhorn-1',
    'corner-alt-bars': 'bullhorn-1',
    'aero-riser': 'bullhorn-1',
    'tt-aero-bars': 'ttbar-1',
    'chronos-tt-extensions': 'ttbar-1',
  };
  const rawBar = typeof input.handlebar === 'string' ? input.handlebar.trim() : '';
  const mappedBar = handlebarMap[rawBar] ?? rawBar;
  const handlebar =
    mappedBar === 'custom' ||
    isCustomToken(mappedBar) ||
    HANDLEBARS.some((h) => h.id === mappedBar)
      ? (mappedBar as BikeConfig['handlebar'])
      : DEFAULT_BIKE_CONFIG.handlebar;
  const handlebarColor =
    typeof input.handlebarColor === 'string' && input.handlebarColor.trim().length > 0
      ? input.handlebarColor
      : DEFAULT_BIKE_CONFIG.handlebarColor;
  const rawStem = typeof input.stem === 'string' ? input.stem.trim() : '';
  const stem =
    isCustomToken(rawStem) || STEMS.some((s) => s.id === rawStem)
      ? (rawStem as BikeConfig['stem'])
      : DEFAULT_BIKE_CONFIG.stem;
  const stemColor =
    typeof input.stemColor === 'string' && input.stemColor.trim().length > 0
      ? input.stemColor
      : DEFAULT_BIKE_CONFIG.stemColor;
  const rawPedal = typeof input.pedalStyle === 'string' ? input.pedalStyle.trim() : '';
  const pedalStyle =
    isCustomToken(rawPedal) || PEDAL_STYLES.some((p) => p.id === rawPedal)
      ? (rawPedal as BikeConfig['pedalStyle'])
      : DEFAULT_BIKE_CONFIG.pedalStyle;
  const tireStyle = TIRE_STYLES.some((t) => t.id === input.tireStyle)
    ? input.tireStyle!
    : DEFAULT_BIKE_CONFIG.tireStyle;
  const gearRatioId = GEAR_RATIOS.some((g) => g.id === input.gearRatioId)
    ? input.gearRatioId!
    : DEFAULT_BIKE_CONFIG.gearRatioId;

  const rawFixieFork = typeof input.fixieFork === 'string' ? input.fixieFork.trim() : '';
  const fixieFork: NonNullable<BikeConfig['fixieFork']> = isCustomToken(rawFixieFork)
    ? rawFixieFork
    : 'stock';

  const category: BikeCategory = input.category === 'mtb' ? 'mtb' : 'fixie';
  const mtbFrameset = MTB_FRAMESETS.some((f) => f.id === input.mtbFrameset)
    ? input.mtbFrameset!
    : DEFAULT_BIKE_CONFIG.mtbFrameset;
  const legacyForkMap: Record<string, BikeConfig['mtbFork']> = {
    'rigid-carbon-tapered': 'enchanted-gravel-27',
    'rigid-hassns-m5': 'hassns-rigid-fork',
    'rigid-3k-utility': 'kocevlo-gravel-fork',
  };
  const rawFork = typeof input.mtbFork === 'string' ? input.mtbFork.trim() : '';
  const mappedFork = legacyForkMap[rawFork] ?? rawFork;
  const mtbFork =
    isCustomToken(mappedFork) || MTB_FORKS.some((f) => f.id === mappedFork)
      ? (mappedFork as BikeConfig['mtbFork'])
      : DEFAULT_BIKE_CONFIG.mtbFork;
  const rawMtbCrank = typeof input.mtbCrankset === 'string' ? input.mtbCrankset.trim() : '';
  const mtbCrankset =
    isCustomToken(rawMtbCrank) || MTB_CRANKSETS.some((c) => c.id === rawMtbCrank)
      ? (rawMtbCrank as BikeConfig['mtbCrankset'])
      : DEFAULT_BIKE_CONFIG.mtbCrankset;
  const rawMtbBar = typeof input.mtbHandlebar === 'string' ? input.mtbHandlebar.trim() : '';
  const mtbHandlebar =
    rawMtbBar === 'custom' ||
    isCustomToken(rawMtbBar) ||
    MTB_HANDLEBARS.some((h) => h.id === rawMtbBar)
      ? (rawMtbBar as BikeConfig['mtbHandlebar'])
      : DEFAULT_BIKE_CONFIG.mtbHandlebar;
  const mtbWheelSize = MTB_WHEEL_SIZES.some((w) => w.id === input.mtbWheelSize)
    ? input.mtbWheelSize!
    : DEFAULT_BIKE_CONFIG.mtbWheelSize;
  const rawMtbWheelset = typeof input.mtbWheelset === 'string' ? input.mtbWheelset.trim() : '';
  const mtbWheelset =
    isCustomToken(rawMtbWheelset) ||
    MTB_WHEELSETS.some((w) => w.id === rawMtbWheelset)
      ? (rawMtbWheelset as BikeConfig['mtbWheelset'])
      : DEFAULT_BIKE_CONFIG.mtbWheelset;
  const mtbChainringTeeth = (MTB_CHAINRING_TEETH as readonly number[]).includes(
    Number(input.mtbChainringTeeth)
  )
    ? Number(input.mtbChainringTeeth)
    : DEFAULT_BIKE_CONFIG.mtbChainringTeeth;

  const chainSlack = Number.isFinite(Number(input.chainSlack))
    ? Math.max(0, Math.min(1, Number(input.chainSlack)))
    : DEFAULT_BIKE_CONFIG.chainSlack;
  const maxSteerAngleDeg = clampMaxSteerAngleDeg(
    input.maxSteerAngleDeg !== undefined
      ? Number(input.maxSteerAngleDeg)
      : DEFAULT_BIKE_CONFIG.maxSteerAngleDeg
  );

  const frameColor =
    typeof input.frameColor === 'string' && input.frameColor.trim().length > 0
      ? input.frameColor
      : DEFAULT_BIKE_CONFIG.frameColor;
  const tsunamiColorway = TSUNAMI_COLORWAYS.some((c) => c.id === input.tsunamiColorway)
    ? input.tsunamiColorway!
    : DEFAULT_BIKE_CONFIG.tsunamiColorway;
  const accentColor =
    typeof input.accentColor === 'string' && input.accentColor.trim().length > 0
      ? input.accentColor
      : DEFAULT_BIKE_CONFIG.accentColor;
  const chainColor =
    typeof input.chainColor === 'string' && input.chainColor.trim().length > 0
      ? input.chainColor
      : DEFAULT_BIKE_CONFIG.chainColor;
  const chainStyle = input.chainStyle === 'olive' ? 'olive' : 'standard';
  const customFrameId =
    typeof input.customFrameId === 'string' && input.customFrameId.trim().length > 0
      ? input.customFrameId.trim()
      : null;
  const customHandlebarId =
    typeof input.customHandlebarId === 'string' && input.customHandlebarId.trim().length > 0
      ? input.customHandlebarId.trim()
      : null;
  const devBikeId =
    typeof input.devBikeId === 'string' && input.devBikeId.trim().length > 0
      ? input.devBikeId.trim()
      : null;

  const clampFit = (v: unknown, fb = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(-0.25, Math.min(0.25, n)) : fb;
  };
  const clampWideFit = (v: unknown, fb = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(-2, Math.min(2, n)) : fb;
  };
  const freeFit = (v: unknown, fb = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const rawFit: Partial<FitmentConfig> = input.fitment ?? {};
  const fitment: FitmentConfig = {
    frameX: clampFit(rawFit.frameX, DEFAULT_FITMENT.frameX),
    frameY: clampFit(rawFit.frameY, DEFAULT_FITMENT.frameY),
    frameZ: clampFit(rawFit.frameZ, DEFAULT_FITMENT.frameZ),
    frontWheelX: clampFit(rawFit.frontWheelX, DEFAULT_FITMENT.frontWheelX),
    frontWheelY: clampFit(rawFit.frontWheelY, DEFAULT_FITMENT.frontWheelY),
    frontWheelZ: clampFit(rawFit.frontWheelZ, DEFAULT_FITMENT.frontWheelZ),
    rearWheelX: clampFit(rawFit.rearWheelX, DEFAULT_FITMENT.rearWheelX),
    rearWheelY: clampFit(rawFit.rearWheelY, DEFAULT_FITMENT.rearWheelY),
    rearWheelZ: clampFit(rawFit.rearWheelZ, DEFAULT_FITMENT.rearWheelZ),
    crankX: clampWideFit(rawFit.crankX, DEFAULT_FITMENT.crankX),
    crankY: clampWideFit(rawFit.crankY, DEFAULT_FITMENT.crankY),
    crankZ: clampWideFit(rawFit.crankZ, DEFAULT_FITMENT.crankZ),
    saddleX: clampFit(rawFit.saddleX, DEFAULT_FITMENT.saddleX),
    saddleY: clampFit(rawFit.saddleY, DEFAULT_FITMENT.saddleY),
    saddleZ: clampFit(rawFit.saddleZ, DEFAULT_FITMENT.saddleZ),
    seatpostBaseX: clampFit(rawFit.seatpostBaseX, DEFAULT_FITMENT.seatpostBaseX),
    seatpostBaseY: clampFit(rawFit.seatpostBaseY, DEFAULT_FITMENT.seatpostBaseY),
    seatpostBaseZ: clampFit(rawFit.seatpostBaseZ, DEFAULT_FITMENT.seatpostBaseZ),
    stemX: clampFit(rawFit.stemX, DEFAULT_FITMENT.stemX),
    stemY: clampFit(rawFit.stemY, DEFAULT_FITMENT.stemY),
    stemZ: clampFit(rawFit.stemZ, DEFAULT_FITMENT.stemZ),
    stemRotX: freeFit(rawFit.stemRotX, DEFAULT_FITMENT.stemRotX),
    stemRotY: freeFit(rawFit.stemRotY, DEFAULT_FITMENT.stemRotY),
    stemRotZ: freeFit(rawFit.stemRotZ, DEFAULT_FITMENT.stemRotZ),
    stemScaleX: Number.isFinite(Number(rawFit.stemScaleX)) && Number(rawFit.stemScaleX) > 0 ? Number(rawFit.stemScaleX) : DEFAULT_FITMENT.stemScaleX,
    stemScaleY: Number.isFinite(Number(rawFit.stemScaleY)) && Number(rawFit.stemScaleY) > 0 ? Number(rawFit.stemScaleY) : DEFAULT_FITMENT.stemScaleY,
    stemScaleZ: Number.isFinite(Number(rawFit.stemScaleZ)) && Number(rawFit.stemScaleZ) > 0 ? Number(rawFit.stemScaleZ) : DEFAULT_FITMENT.stemScaleZ,
    forkX: freeFit(rawFit.forkX, DEFAULT_FITMENT.forkX),
    forkY: freeFit(rawFit.forkY, DEFAULT_FITMENT.forkY),
    forkZ: freeFit(rawFit.forkZ, DEFAULT_FITMENT.forkZ),
    forkRotX: freeFit(rawFit.forkRotX, DEFAULT_FITMENT.forkRotX),
    forkRotY: freeFit(rawFit.forkRotY, DEFAULT_FITMENT.forkRotY),
    forkRotZ: freeFit(rawFit.forkRotZ, DEFAULT_FITMENT.forkRotZ),
    forkScaleX: Number.isFinite(Number(rawFit.forkScaleX)) && Number(rawFit.forkScaleX) > 0 ? Number(rawFit.forkScaleX) : DEFAULT_FITMENT.forkScaleX,
    forkScaleY: Number.isFinite(Number(rawFit.forkScaleY)) && Number(rawFit.forkScaleY) > 0 ? Number(rawFit.forkScaleY) : DEFAULT_FITMENT.forkScaleY,
    forkScaleZ: Number.isFinite(Number(rawFit.forkScaleZ)) && Number(rawFit.forkScaleZ) > 0 ? Number(rawFit.forkScaleZ) : DEFAULT_FITMENT.forkScaleZ,
    forkPivotX: clampWideFit(rawFit.forkPivotX, DEFAULT_FITMENT.forkPivotX),
    forkPivotY: clampWideFit(rawFit.forkPivotY, DEFAULT_FITMENT.forkPivotY),
    forkPivotZ: clampWideFit(rawFit.forkPivotZ, DEFAULT_FITMENT.forkPivotZ),
    forkPivotRotX: freeFit(rawFit.forkPivotRotX, DEFAULT_FITMENT.forkPivotRotX),
    forkPivotRotY: freeFit(rawFit.forkPivotRotY, DEFAULT_FITMENT.forkPivotRotY),
    forkPivotRotZ: freeFit(rawFit.forkPivotRotZ, DEFAULT_FITMENT.forkPivotRotZ),
    handlebarX: freeFit(rawFit.handlebarX, DEFAULT_FITMENT.handlebarX),
    handlebarY: freeFit(rawFit.handlebarY, DEFAULT_FITMENT.handlebarY),
    handlebarZ: freeFit(rawFit.handlebarZ, DEFAULT_FITMENT.handlebarZ),
    handlebarRotX: freeFit(rawFit.handlebarRotX, DEFAULT_FITMENT.handlebarRotX),
    handlebarRotY: freeFit(rawFit.handlebarRotY, DEFAULT_FITMENT.handlebarRotY),
    handlebarRotZ: freeFit(rawFit.handlebarRotZ, DEFAULT_FITMENT.handlebarRotZ),
    standPitch: freeFit(rawFit.standPitch, DEFAULT_FITMENT.standPitch),
    groundOffset: freeFit(rawFit.groundOffset, DEFAULT_FITMENT.groundOffset),
    leftBrakeLeverX: freeFit(rawFit.leftBrakeLeverX, DEFAULT_FITMENT.leftBrakeLeverX),
    leftBrakeLeverY: freeFit(rawFit.leftBrakeLeverY, DEFAULT_FITMENT.leftBrakeLeverY),
    leftBrakeLeverZ: freeFit(rawFit.leftBrakeLeverZ, DEFAULT_FITMENT.leftBrakeLeverZ),
    leftBrakeLeverRotX: freeFit(rawFit.leftBrakeLeverRotX, DEFAULT_FITMENT.leftBrakeLeverRotX),
    leftBrakeLeverRotY: freeFit(rawFit.leftBrakeLeverRotY, DEFAULT_FITMENT.leftBrakeLeverRotY),
    leftBrakeLeverRotZ: freeFit(rawFit.leftBrakeLeverRotZ, DEFAULT_FITMENT.leftBrakeLeverRotZ),
    rightBrakeLeverX: freeFit(rawFit.rightBrakeLeverX, DEFAULT_FITMENT.rightBrakeLeverX),
    rightBrakeLeverY: freeFit(rawFit.rightBrakeLeverY, DEFAULT_FITMENT.rightBrakeLeverY),
    rightBrakeLeverZ: freeFit(rawFit.rightBrakeLeverZ, DEFAULT_FITMENT.rightBrakeLeverZ),
    rightBrakeLeverRotX: freeFit(rawFit.rightBrakeLeverRotX, DEFAULT_FITMENT.rightBrakeLeverRotX),
    rightBrakeLeverRotY: freeFit(rawFit.rightBrakeLeverRotY, DEFAULT_FITMENT.rightBrakeLeverRotY),
    rightBrakeLeverRotZ: freeFit(rawFit.rightBrakeLeverRotZ, DEFAULT_FITMENT.rightBrakeLeverRotZ),
    shifterX: freeFit(rawFit.shifterX, DEFAULT_FITMENT.shifterX),
    shifterY: freeFit(rawFit.shifterY, DEFAULT_FITMENT.shifterY),
    shifterZ: freeFit(rawFit.shifterZ, DEFAULT_FITMENT.shifterZ),
    shifterRotX: freeFit(rawFit.shifterRotX, DEFAULT_FITMENT.shifterRotX),
    shifterRotY: freeFit(rawFit.shifterRotY, DEFAULT_FITMENT.shifterRotY),
    shifterRotZ: freeFit(rawFit.shifterRotZ, DEFAULT_FITMENT.shifterRotZ),
    frontCableStartX: freeFit(rawFit.frontCableStartX, DEFAULT_FITMENT.frontCableStartX),
    frontCableStartY: freeFit(rawFit.frontCableStartY, DEFAULT_FITMENT.frontCableStartY),
    frontCableStartZ: freeFit(rawFit.frontCableStartZ, DEFAULT_FITMENT.frontCableStartZ),
    frontCableStartRotX: freeFit(rawFit.frontCableStartRotX, DEFAULT_FITMENT.frontCableStartRotX),
    frontCableStartRotY: freeFit(rawFit.frontCableStartRotY, DEFAULT_FITMENT.frontCableStartRotY),
    frontCableStartRotZ: freeFit(rawFit.frontCableStartRotZ, DEFAULT_FITMENT.frontCableStartRotZ),
    frontCableEndX: freeFit(rawFit.frontCableEndX, DEFAULT_FITMENT.frontCableEndX),
    frontCableEndY: freeFit(rawFit.frontCableEndY, DEFAULT_FITMENT.frontCableEndY),
    frontCableEndZ: freeFit(rawFit.frontCableEndZ, DEFAULT_FITMENT.frontCableEndZ),
    frontCableEndRotX: freeFit(rawFit.frontCableEndRotX, DEFAULT_FITMENT.frontCableEndRotX),
    frontCableEndRotY: freeFit(rawFit.frontCableEndRotY, DEFAULT_FITMENT.frontCableEndRotY),
    frontCableEndRotZ: freeFit(rawFit.frontCableEndRotZ, DEFAULT_FITMENT.frontCableEndRotZ),
    rearBrakeHeadStartX: freeFit(rawFit.rearBrakeHeadStartX, DEFAULT_FITMENT.rearBrakeHeadStartX),
    rearBrakeHeadStartY: freeFit(rawFit.rearBrakeHeadStartY, DEFAULT_FITMENT.rearBrakeHeadStartY),
    rearBrakeHeadStartZ: freeFit(rawFit.rearBrakeHeadStartZ, DEFAULT_FITMENT.rearBrakeHeadStartZ),
    rearBrakeHeadStartRotX: freeFit(rawFit.rearBrakeHeadStartRotX, DEFAULT_FITMENT.rearBrakeHeadStartRotX),
    rearBrakeHeadStartRotY: freeFit(rawFit.rearBrakeHeadStartRotY, DEFAULT_FITMENT.rearBrakeHeadStartRotY),
    rearBrakeHeadStartRotZ: freeFit(rawFit.rearBrakeHeadStartRotZ, DEFAULT_FITMENT.rearBrakeHeadStartRotZ),
    rearBrakeHeadEndX: freeFit(rawFit.rearBrakeHeadEndX, DEFAULT_FITMENT.rearBrakeHeadEndX),
    rearBrakeHeadEndY: freeFit(rawFit.rearBrakeHeadEndY, DEFAULT_FITMENT.rearBrakeHeadEndY),
    rearBrakeHeadEndZ: freeFit(rawFit.rearBrakeHeadEndZ, DEFAULT_FITMENT.rearBrakeHeadEndZ),
    rearBrakeHeadEndRotX: freeFit(rawFit.rearBrakeHeadEndRotX, DEFAULT_FITMENT.rearBrakeHeadEndRotX),
    rearBrakeHeadEndRotY: freeFit(rawFit.rearBrakeHeadEndRotY, DEFAULT_FITMENT.rearBrakeHeadEndRotY),
    rearBrakeHeadEndRotZ: freeFit(rawFit.rearBrakeHeadEndRotZ, DEFAULT_FITMENT.rearBrakeHeadEndRotZ),
    rearBrakeTailStartX: freeFit(rawFit.rearBrakeTailStartX, DEFAULT_FITMENT.rearBrakeTailStartX),
    rearBrakeTailStartY: freeFit(rawFit.rearBrakeTailStartY, DEFAULT_FITMENT.rearBrakeTailStartY),
    rearBrakeTailStartZ: freeFit(rawFit.rearBrakeTailStartZ, DEFAULT_FITMENT.rearBrakeTailStartZ),
    rearBrakeTailStartRotX: freeFit(rawFit.rearBrakeTailStartRotX, DEFAULT_FITMENT.rearBrakeTailStartRotX),
    rearBrakeTailStartRotY: freeFit(rawFit.rearBrakeTailStartRotY, DEFAULT_FITMENT.rearBrakeTailStartRotY),
    rearBrakeTailStartRotZ: freeFit(rawFit.rearBrakeTailStartRotZ, DEFAULT_FITMENT.rearBrakeTailStartRotZ),
    rearBrakeTailEndX: freeFit(rawFit.rearBrakeTailEndX, DEFAULT_FITMENT.rearBrakeTailEndX),
    rearBrakeTailEndY: freeFit(rawFit.rearBrakeTailEndY, DEFAULT_FITMENT.rearBrakeTailEndY),
    rearBrakeTailEndZ: freeFit(rawFit.rearBrakeTailEndZ, DEFAULT_FITMENT.rearBrakeTailEndZ),
    rearBrakeTailEndRotX: freeFit(rawFit.rearBrakeTailEndRotX, DEFAULT_FITMENT.rearBrakeTailEndRotX),
    rearBrakeTailEndRotY: freeFit(rawFit.rearBrakeTailEndRotY, DEFAULT_FITMENT.rearBrakeTailEndRotY),
    rearBrakeTailEndRotZ: freeFit(rawFit.rearBrakeTailEndRotZ, DEFAULT_FITMENT.rearBrakeTailEndRotZ),
    shiftHeadStartX: freeFit(rawFit.shiftHeadStartX, DEFAULT_FITMENT.shiftHeadStartX),
    shiftHeadStartY: freeFit(rawFit.shiftHeadStartY, DEFAULT_FITMENT.shiftHeadStartY),
    shiftHeadStartZ: freeFit(rawFit.shiftHeadStartZ, DEFAULT_FITMENT.shiftHeadStartZ),
    shiftHeadStartRotX: freeFit(rawFit.shiftHeadStartRotX, DEFAULT_FITMENT.shiftHeadStartRotX),
    shiftHeadStartRotY: freeFit(rawFit.shiftHeadStartRotY, DEFAULT_FITMENT.shiftHeadStartRotY),
    shiftHeadStartRotZ: freeFit(rawFit.shiftHeadStartRotZ, DEFAULT_FITMENT.shiftHeadStartRotZ),
    shiftHeadEndX: freeFit(rawFit.shiftHeadEndX, DEFAULT_FITMENT.shiftHeadEndX),
    shiftHeadEndY: freeFit(rawFit.shiftHeadEndY, DEFAULT_FITMENT.shiftHeadEndY),
    shiftHeadEndZ: freeFit(rawFit.shiftHeadEndZ, DEFAULT_FITMENT.shiftHeadEndZ),
    shiftHeadEndRotX: freeFit(rawFit.shiftHeadEndRotX, DEFAULT_FITMENT.shiftHeadEndRotX),
    shiftHeadEndRotY: freeFit(rawFit.shiftHeadEndRotY, DEFAULT_FITMENT.shiftHeadEndRotY),
    shiftHeadEndRotZ: freeFit(rawFit.shiftHeadEndRotZ, DEFAULT_FITMENT.shiftHeadEndRotZ),
    shiftTailStartX: freeFit(rawFit.shiftTailStartX, DEFAULT_FITMENT.shiftTailStartX),
    shiftTailStartY: freeFit(rawFit.shiftTailStartY, DEFAULT_FITMENT.shiftTailStartY),
    shiftTailStartZ: freeFit(rawFit.shiftTailStartZ, DEFAULT_FITMENT.shiftTailStartZ),
    shiftTailStartRotX: freeFit(rawFit.shiftTailStartRotX, DEFAULT_FITMENT.shiftTailStartRotX),
    shiftTailStartRotY: freeFit(rawFit.shiftTailStartRotY, DEFAULT_FITMENT.shiftTailStartRotY),
    shiftTailStartRotZ: freeFit(rawFit.shiftTailStartRotZ, DEFAULT_FITMENT.shiftTailStartRotZ),
    shiftTailEndX: freeFit(rawFit.shiftTailEndX, DEFAULT_FITMENT.shiftTailEndX),
    shiftTailEndY: freeFit(rawFit.shiftTailEndY, DEFAULT_FITMENT.shiftTailEndY),
    shiftTailEndZ: freeFit(rawFit.shiftTailEndZ, DEFAULT_FITMENT.shiftTailEndZ),
    shiftTailEndRotX: freeFit(rawFit.shiftTailEndRotX, DEFAULT_FITMENT.shiftTailEndRotX),
    shiftTailEndRotY: freeFit(rawFit.shiftTailEndRotY, DEFAULT_FITMENT.shiftTailEndRotY),
    shiftTailEndRotZ: freeFit(rawFit.shiftTailEndRotZ, DEFAULT_FITMENT.shiftTailEndRotZ),
  };

  const rawRider: Partial<RiderCustomization> = input.rider ?? {};
  const rider = {
    characterVariant: normalizeCharacterVariantId(rawRider.characterVariant),
    jerseyId: JERSEY_DESIGNS.some((j) => j.id === rawRider.jerseyId)
      ? rawRider.jerseyId!
      : DEFAULT_RIDER_CUSTOMIZATION.jerseyId,
    helmetId: HELMET_STYLES.some((h) => h.id === rawRider.helmetId)
      ? rawRider.helmetId!
      : DEFAULT_RIDER_CUSTOMIZATION.helmetId,
    helmetColor:
      typeof rawRider.helmetColor === 'string' && rawRider.helmetColor.trim()
        ? rawRider.helmetColor
        : DEFAULT_RIDER_CUSTOMIZATION.helmetColor,
    shadesId: SHADES_STYLES.some((s) => s.id === rawRider.shadesId)
      ? rawRider.shadesId!
      : DEFAULT_RIDER_CUSTOMIZATION.shadesId,
    shadesTint:
      typeof rawRider.shadesTint === 'string' && rawRider.shadesTint.trim()
        ? rawRider.shadesTint
        : DEFAULT_RIDER_CUSTOMIZATION.shadesTint,
    skinTone:
      typeof rawRider.skinTone === 'string' && rawRider.skinTone.trim()
        ? rawRider.skinTone
        : DEFAULT_RIDER_CUSTOMIZATION.skinTone,
  };

  const customPartIds: Partial<Record<string, string>> = {};
  if (input.customPartIds && typeof input.customPartIds === 'object') {
    for (const [slotKey, partIdVal] of Object.entries(input.customPartIds)) {
      const cleanSlot = typeof slotKey === 'string' ? slotKey.trim() : '';
      const cleanPartId = typeof partIdVal === 'string' ? partIdVal.trim() : '';
      if (cleanSlot && cleanPartId) {
        customPartIds[cleanSlot] = cleanPartId;
      }
    }
  }
  const extraCustomParts: string[] = Array.isArray(input.extraCustomParts)
    ? Array.from(
        new Set(
          input.extraCustomParts
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim())
        )
      )
    : [];

  return {
    ...DEFAULT_BIKE_CONFIG,
    category,
    frameset,
    fixieFork,
    customFrameId,
    customHandlebarId,
    devBikeId,
    customPartIds,
    extraCustomParts,
    wheelset,
    crankset,
    handlebar,
    handlebarColor,
    stem,
    stemColor,
    pedalStyle,
    tireStyle,
    rearTailLight:
      typeof input.rearTailLight === 'boolean'
        ? input.rearTailLight
        : DEFAULT_BIKE_CONFIG.rearTailLight,
    discImageUrl: typeof input.discImageUrl === 'string' ? input.discImageUrl : '',
    frameColor,
    tsunamiColorway,
    accentColor,
    chainColor,
    chainStyle,
    gearRatioId,
    mtbFrameset,
    mtbFork,
    mtbCrankset,
    mtbHandlebar,
    mtbWheelSize,
    mtbWheelset,
    mtbChainringTeeth,
    mtbCustomPaint: Boolean(input.mtbCustomPaint),
    mtbHub: normalizeMtbHubConfig(input.mtbHub),
    chainSlack,
    maxSteerAngleDeg,
    fitment,
    rider,
  };
}

export function cloneBikeConfig(config: BikeConfig): BikeConfig {
  return normalizeBikeConfig(config);
}

export function sanitizeBuildName(rawName: string, fallbackConfig: BikeConfig): string {
  const collapsed = rawName.replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    return suggestBuildName(fallbackConfig);
  }
  return collapsed.slice(0, MAX_BUILD_NAME_LENGTH);
}

export function suggestBuildName(config: BikeConfig): string {
  const normalized = normalizeBikeConfig(config);
  if (normalized.category === 'mtb') {
    const frame =
      ALL_MTB_FRAMESETS.find((f) => f.id === normalized.mtbFrameset)?.name ?? 'MTB Crit';
    const shortFrame = frame.replace(/\s+(Carbon|HT|Pro)$/i, '');
    return `${shortFrame} · ${normalized.mtbChainringTeeth}T ${normalized.mtbWheelSize}`.slice(
      0,
      MAX_BUILD_NAME_LENGTH
    );
  }
  const frame =
    normalized.frameset === 'custom'
      ? 'Custom Frame'
      : FRAMESETS.find((f) => f.id === normalized.frameset)?.name ?? 'Track Build';
  const shortFrame = frame.replace(/\s+(Street Track|Track|Pursuit)$/i, '');
  const ratio = GEAR_RATIOS.find((g) => g.id === normalized.gearRatioId);
  const ratioTag = ratio ? `${ratio.chainringTeeth}/${ratio.cogTeeth}` : normalized.gearRatioId;
  return `${shortFrame} · ${ratioTag}`.slice(0, MAX_BUILD_NAME_LENGTH);
}

export function describeBikeBuild(
  config: BikeConfig,
  customWheelsets?: Array<{ id: string; name: string; chassis: BikeCategory }>
): string {
  const normalized = normalizeBikeConfig(config);
  const resolveWsName = (chassis: BikeCategory, id: string, fallbackList: Array<{ id: string; name: string }>) => {
    if (id.startsWith('custom:')) {
      const cId = id.slice(7);
      const found = customWheelsets?.find((w) => w.id === cId && w.chassis === chassis);
      if (found) return found.name;
      return 'Custom 3D Wheelset';
    }
    return fallbackList.find((w) => w.id === id)?.name ?? id;
  };
  if (normalized.category === 'mtb') {
    const frame =
      ALL_MTB_FRAMESETS.find((f) => f.id === normalized.mtbFrameset)?.name ?? normalized.mtbFrameset;
    const wheels = resolveWsName('mtb', normalized.mtbWheelset, MTB_WHEELSETS);
    const crank =
      MTB_CRANKSETS.find((c) => c.id === normalized.mtbCrankset)?.name ?? normalized.mtbCrankset;
    const hubSuffix =
      normalized.mtbHub.mode === 'custom' && normalized.mtbHub.customSoundName
        ? ` · Hub: ${normalized.mtbHub.customSoundName}`
        : '';
    return `${frame} · ${normalized.mtbWheelSize} ${wheels} · ${crank} ${normalized.mtbChainringTeeth}T${hubSuffix}`;
  }
  const baseFrame =
    normalized.frameset === 'custom'
      ? 'Custom 3D Frame'
      : FRAMESETS.find((f) => f.id === normalized.frameset)?.name ?? normalized.frameset;
  const frame =
    normalized.frameset === 'tsunami-snm100'
      ? `${baseFrame} (${TSUNAMI_COLORWAYS.find((c) => c.id === normalized.tsunamiColorway)?.name ?? 'Red'})`
      : baseFrame;
  const wheels = resolveWsName('fixie', normalized.wheelset, WHEELSETS);
  const ratio = GEAR_RATIOS.find((g) => g.id === normalized.gearRatioId);
  const ratioTag = ratio ? `${ratio.chainringTeeth}/${ratio.cogTeeth}` : normalized.gearRatioId;
  return `${frame} · ${wheels} · ${ratioTag}`;
}

export function getBuildDisplayColors(config: BikeConfig): {
  frameHex: string;
  accentHex: string;
} {
  const normalized = normalizeBikeConfig(config);
  if (normalized.category === 'mtb' && !normalized.mtbCustomPaint) {
    const factoryHex =
      ALL_MTB_FRAMESETS.find((f) => f.id === normalized.mtbFrameset)?.factoryHex ??
      normalized.frameColor;
    return { frameHex: factoryHex, accentHex: normalized.accentColor };
  }
  return { frameHex: normalized.frameColor, accentHex: normalized.accentColor };
}

export function areBikeConfigsEqual(a: BikeConfig, b: BikeConfig): boolean {
  const ca = normalizeBikeConfig(a);
  const cb = normalizeBikeConfig(b);
  if (ca.category !== cb.category) return false;

  const sharedMatch =
    ca.pedalStyle === cb.pedalStyle &&
    ca.tireStyle === cb.tireStyle &&
    ca.rearTailLight === cb.rearTailLight &&
    ca.accentColor === cb.accentColor &&
    ca.stem === cb.stem &&
    ca.stemColor === cb.stemColor &&
    ca.chainColor === cb.chainColor &&
    ca.chainStyle === cb.chainStyle &&
    normalizeCharacterVariantId(ca.rider.characterVariant) ===
      normalizeCharacterVariantId(cb.rider.characterVariant) &&
    ca.rider.jerseyId === cb.rider.jerseyId &&
    ca.rider.helmetId === cb.rider.helmetId &&
    ca.rider.helmetColor === cb.rider.helmetColor &&
    ca.rider.shadesId === cb.rider.shadesId &&
    ca.rider.shadesTint === cb.rider.shadesTint &&
    ca.rider.skinTone === cb.rider.skinTone &&
    Math.abs(ca.fitment.frameX - cb.fitment.frameX) < 0.002 &&
    Math.abs(ca.fitment.frameY - cb.fitment.frameY) < 0.002 &&
    Math.abs(ca.fitment.frameZ - cb.fitment.frameZ) < 0.002 &&
    Math.abs(ca.fitment.frontWheelX - cb.fitment.frontWheelX) < 0.002 &&
    Math.abs(ca.fitment.frontWheelY - cb.fitment.frontWheelY) < 0.002 &&
    Math.abs(ca.fitment.frontWheelZ - cb.fitment.frontWheelZ) < 0.002 &&
    Math.abs(ca.fitment.rearWheelX - cb.fitment.rearWheelX) < 0.002 &&
    Math.abs(ca.fitment.rearWheelY - cb.fitment.rearWheelY) < 0.002 &&
    Math.abs(ca.fitment.rearWheelZ - cb.fitment.rearWheelZ) < 0.002 &&
    Math.abs(ca.fitment.crankX - cb.fitment.crankX) < 0.002 &&
    Math.abs(ca.fitment.crankY - cb.fitment.crankY) < 0.002 &&
    Math.abs(ca.fitment.crankZ - cb.fitment.crankZ) < 0.002 &&
    Math.abs(ca.fitment.saddleX - cb.fitment.saddleX) < 0.002 &&
    Math.abs(ca.fitment.saddleY - cb.fitment.saddleY) < 0.002 &&
    Math.abs(ca.fitment.saddleZ - cb.fitment.saddleZ) < 0.002 &&
    Math.abs(ca.fitment.seatpostBaseX - cb.fitment.seatpostBaseX) < 0.002 &&
    Math.abs(ca.fitment.seatpostBaseY - cb.fitment.seatpostBaseY) < 0.002 &&
    Math.abs(ca.fitment.seatpostBaseZ - cb.fitment.seatpostBaseZ) < 0.002 &&
    Math.abs(ca.fitment.stemX - cb.fitment.stemX) < 0.002 &&
    Math.abs(ca.fitment.stemY - cb.fitment.stemY) < 0.002 &&
    Math.abs(ca.fitment.stemZ - cb.fitment.stemZ) < 0.002 &&
    Math.abs(ca.fitment.stemRotX - cb.fitment.stemRotX) < 0.01 &&
    Math.abs(ca.fitment.stemRotY - cb.fitment.stemRotY) < 0.01 &&
    Math.abs(ca.fitment.stemRotZ - cb.fitment.stemRotZ) < 0.01 &&
    Math.abs(ca.fitment.stemScaleX - cb.fitment.stemScaleX) < 0.002 &&
    Math.abs(ca.fitment.stemScaleY - cb.fitment.stemScaleY) < 0.002 &&
    Math.abs(ca.fitment.stemScaleZ - cb.fitment.stemScaleZ) < 0.002 &&
    Math.abs(ca.fitment.forkX - cb.fitment.forkX) < 0.002 &&
    Math.abs(ca.fitment.forkY - cb.fitment.forkY) < 0.002 &&
    Math.abs(ca.fitment.forkZ - cb.fitment.forkZ) < 0.002 &&
    Math.abs(ca.fitment.forkRotX - cb.fitment.forkRotX) < 0.01 &&
    Math.abs(ca.fitment.forkRotY - cb.fitment.forkRotY) < 0.01 &&
    Math.abs(ca.fitment.forkRotZ - cb.fitment.forkRotZ) < 0.01 &&
    Math.abs(ca.fitment.forkScaleX - cb.fitment.forkScaleX) < 0.002 &&
    Math.abs(ca.fitment.forkScaleY - cb.fitment.forkScaleY) < 0.002 &&
    Math.abs(ca.fitment.forkScaleZ - cb.fitment.forkScaleZ) < 0.002 &&
    Math.abs(ca.fitment.forkPivotX - cb.fitment.forkPivotX) < 0.002 &&
    Math.abs(ca.fitment.forkPivotY - cb.fitment.forkPivotY) < 0.002 &&
    Math.abs(ca.fitment.forkPivotZ - cb.fitment.forkPivotZ) < 0.002 &&
    Math.abs(ca.fitment.forkPivotRotX - cb.fitment.forkPivotRotX) < 0.01 &&
    Math.abs(ca.fitment.forkPivotRotY - cb.fitment.forkPivotRotY) < 0.01 &&
    Math.abs(ca.fitment.forkPivotRotZ - cb.fitment.forkPivotRotZ) < 0.01 &&
    Math.abs(ca.fitment.standPitch - cb.fitment.standPitch) < 0.05 &&
    Math.abs(ca.fitment.groundOffset - cb.fitment.groundOffset) < 0.002 &&
    ([
      'frontCableStart',
      'frontCableEnd',
      'rearBrakeHeadStart',
      'rearBrakeHeadEnd',
      'rearBrakeTailStart',
      'rearBrakeTailEnd',
      'shiftHeadStart',
      'shiftHeadEnd',
      'shiftTailStart',
      'shiftTailEnd',
    ] as const).every((ck) => {
      const fa = ca.fitment as unknown as Record<string, number>;
      const fb = cb.fitment as unknown as Record<string, number>;
      return (
        Math.abs((fa[`${ck}X`] ?? 0) - (fb[`${ck}X`] ?? 0)) < 0.002 &&
        Math.abs((fa[`${ck}Y`] ?? 0) - (fb[`${ck}Y`] ?? 0)) < 0.002 &&
        Math.abs((fa[`${ck}Z`] ?? 0) - (fb[`${ck}Z`] ?? 0)) < 0.002 &&
        Math.abs((fa[`${ck}RotX`] ?? 0) - (fb[`${ck}RotX`] ?? 0)) < 0.05 &&
        Math.abs((fa[`${ck}RotY`] ?? 0) - (fb[`${ck}RotY`] ?? 0)) < 0.05 &&
        Math.abs((fa[`${ck}RotZ`] ?? 0) - (fb[`${ck}RotZ`] ?? 0)) < 0.05
      );
    }) &&
    Math.abs(ca.chainSlack - cb.chainSlack) < 0.005 &&
    ca.maxSteerAngleDeg === cb.maxSteerAngleDeg;

  if (!sharedMatch) return false;

  const customPartMapEqual = (() => {
    const aEntries = Object.entries(ca.customPartIds ?? {}).filter(([, v]) => Boolean(v));
    const bEntries = Object.entries(cb.customPartIds ?? {}).filter(([, v]) => Boolean(v));
    if (aEntries.length !== bEntries.length) return false;
    return aEntries.every(([k, v]) => cb.customPartIds?.[k] === v);
  })();
  const extraPartsEqual = (() => {
    const aExtras = ca.extraCustomParts ?? [];
    const bExtras = cb.extraCustomParts ?? [];
    if (aExtras.length !== bExtras.length) return false;
    return aExtras.every((v) => bExtras.includes(v));
  })();
  if (!customPartMapEqual || !extraPartsEqual) return false;

  if (ca.category === 'mtb') {
    const paintMatches =
      ca.mtbCustomPaint === cb.mtbCustomPaint &&
      (!ca.mtbCustomPaint || ca.frameColor === cb.frameColor);
    return (
      paintMatches &&
      ca.devBikeId === cb.devBikeId &&
      ca.mtbFrameset === cb.mtbFrameset &&
      ca.mtbFork === cb.mtbFork &&
      ca.mtbCrankset === cb.mtbCrankset &&
      ca.mtbHandlebar === cb.mtbHandlebar &&
      ca.customHandlebarId === cb.customHandlebarId &&
      ca.mtbWheelSize === cb.mtbWheelSize &&
      ca.mtbWheelset === cb.mtbWheelset &&
      ca.mtbChainringTeeth === cb.mtbChainringTeeth &&
      areMtbHubConfigsEqual(ca.mtbHub, cb.mtbHub)
    );
  }

  return (
    ca.frameColor === cb.frameColor &&
    ca.devBikeId === cb.devBikeId &&
    ca.frameset === cb.frameset &&
    (ca.fixieFork ?? 'stock') === (cb.fixieFork ?? 'stock') &&
    (ca.frameset !== 'tsunami-snm100' || ca.tsunamiColorway === cb.tsunamiColorway) &&
    ca.customFrameId === cb.customFrameId &&
    ca.wheelset === cb.wheelset &&
    ca.crankset === cb.crankset &&
    ca.handlebar === cb.handlebar &&
    ca.handlebarColor === cb.handlebarColor &&
    ca.customHandlebarId === cb.customHandlebarId &&
    ca.gearRatioId === cb.gearRatioId &&
    ca.discImageUrl === cb.discImageUrl
  );
}

export function getSavedBuildLoadability(
  build: Pick<SavedBikeBuild, 'category'>,
  raceMtbOnly: boolean,
  dragFixieOnly = false
): { loadable: boolean; reason?: string } {
  if (raceMtbOnly && build.category === 'fixie') {
    return {
      loadable: false,
      reason: 'Criterium Race allows MTB builds only',
    };
  }
  if (dragFixieOnly && build.category === 'mtb') {
    return {
      loadable: false,
      reason: '200m Drag Sprint allows Fixie builds only',
    };
  }
  return { loadable: true };
}

export function createDefaultCategoryBuilds(): CategoryBikeBuilds {
  return {
    fixie: cloneBikeConfig(DEFAULT_FIXIE_STOCK_CONFIG),
    mtb: cloneBikeConfig(DEFAULT_MTB_STOCK_CONFIG),
  };
}

export function normalizeCategoryBuilds(
  raw?: Partial<CategoryBikeBuilds> | null
): CategoryBikeBuilds {
  const defaults = createDefaultCategoryBuilds();
  return {
    fixie: raw?.fixie
      ? normalizeBikeConfig({ ...raw.fixie, category: 'fixie' })
      : defaults.fixie,
    mtb: raw?.mtb
      ? normalizeBikeConfig({ ...raw.mtb, category: 'mtb' })
      : defaults.mtb,
  };
}

export function switchBikeCategory(
  categoryBuilds: CategoryBikeBuilds,
  currentConfig: BikeConfig,
  targetCategory: BikeCategory
): { nextConfig: BikeConfig; nextCategoryBuilds: CategoryBikeBuilds } {
  const savedCurrent = cloneBikeConfig(currentConfig);
  const nextCategoryBuilds: CategoryBikeBuilds = {
    ...categoryBuilds,
    [savedCurrent.category]: savedCurrent,
  };
  const nextConfig = cloneBikeConfig({
    ...nextCategoryBuilds[targetCategory],
    category: targetCategory,
  });
  return { nextConfig, nextCategoryBuilds };
}

export function createDefaultSavedBuilds(nowMs = Date.now()): SavedBikeBuild[] {
  const fixiePreset = cloneBikeConfig(DEFAULT_FIXIE_STOCK_CONFIG);
  const mtbPreset = cloneBikeConfig(DEFAULT_MTB_STOCK_CONFIG);

  return [
    {
      id: 'preset-fixie-track',
      name: 'Tsunami SNM100 · 49/15',
      category: 'fixie',
      config: fixiePreset,
      createdAt: nowMs - 2000,
      updatedAt: nowMs - 2000,
    },
    {
      id: 'preset-mtb-crit',
      name: 'ELVES Nandor 27.5 · 42T 29er',
      category: 'mtb',
      config: mtbPreset,
      createdAt: nowMs - 1000,
      updatedAt: nowMs - 1000,
    },
  ];
}

export function normalizeSavedBuilds(raw: unknown): SavedBikeBuild[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: SavedBikeBuild[] = [];

  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<SavedBikeBuild>;
    const normalizedConfig = normalizeBikeConfig(
      obj.config && typeof obj.config === 'object' ? obj.config : null
    );
    const baseId =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim()
        : `build-${i + 1}`;
    let uniqueId = baseId;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}-${suffix++}`;
    }
    seenIds.add(uniqueId);

    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();
    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : createdAt;

    out.push({
      id: uniqueId,
      name: sanitizeBuildName(typeof obj.name === 'string' ? obj.name : '', normalizedConfig),
      category: normalizedConfig.category,
      config: normalizedConfig,
      createdAt,
      updatedAt,
    });
  }

  return out;
}

export function generateSavedBuildId(builds: SavedBikeBuild[], nowMs = Date.now()): string {
  const existing = new Set(builds.map((b) => b.id));
  let counter = builds.length + 1;
  let candidate = `build-${nowMs}-${counter}`;
  while (existing.has(candidate)) {
    counter += 1;
    candidate = `build-${nowMs}-${counter}`;
  }
  return candidate;
}

export function createSavedBuild(
  builds: SavedBikeBuild[],
  rawName: string,
  config: BikeConfig,
  nowMs = Date.now()
): { builds: SavedBikeBuild[]; saved: SavedBikeBuild } {
  const normalizedConfig = cloneBikeConfig(config);
  const saved: SavedBikeBuild = {
    id: generateSavedBuildId(builds, nowMs),
    name: sanitizeBuildName(rawName, normalizedConfig),
    category: normalizedConfig.category,
    config: normalizedConfig,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
  return {
    builds: [saved, ...builds],
    saved,
  };
}

export function updateSavedBuild(
  builds: SavedBikeBuild[],
  id: string,
  config: BikeConfig,
  rawName?: string,
  nowMs = Date.now()
): SavedBikeBuild[] {
  const normalizedConfig = cloneBikeConfig(config);
  return builds.map((item) => {
    if (item.id !== id) return item;
    return {
      ...item,
      name:
        typeof rawName === 'string'
          ? sanitizeBuildName(rawName, normalizedConfig)
          : item.name,
      category: normalizedConfig.category,
      config: normalizedConfig,
      updatedAt: nowMs,
    };
  });
}

export function renameSavedBuild(
  builds: SavedBikeBuild[],
  id: string,
  rawName: string,
  nowMs = Date.now()
): SavedBikeBuild[] {
  return builds.map((item) => {
    if (item.id !== id) return item;
    const nextName = sanitizeBuildName(rawName, item.config);
    return {
      ...item,
      name: nextName,
      updatedAt: nowMs,
    };
  });
}

export function deleteSavedBuild(builds: SavedBikeBuild[], id: string): SavedBikeBuild[] {
  return builds.filter((item) => item.id !== id);
}

export function findMatchingSavedBuild(
  builds: SavedBikeBuild[],
  config: BikeConfig,
  preferredId?: string | null
): SavedBikeBuild | null {
  if (preferredId) {
    const preferred = builds.find((b) => b.id === preferredId);
    if (preferred && areBikeConfigsEqual(preferred.config, config)) {
      return preferred;
    }
  }
  return builds.find((b) => areBikeConfigsEqual(b.config, config)) ?? null;
}

export function exportBikeBuildToFile(build: SavedBikeBuild) {
  try {
    const json = JSON.stringify(build, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const safeName = (build.name || 'bike-build').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerProtectedDownload({
      blob,
      filename: `${safeName}.bkbd`,
    });
  } catch {
    // ignore
  }
}

export function exportCurrentBikeBuildToFile(config: BikeConfig, buildName?: string) {
  const name = sanitizeBuildName(buildName || '', config);
  const build: SavedBikeBuild = {
    id: 'export_' + Date.now(),
    name,
    category: config.category,
    config: normalizeBikeConfig(config),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  exportBikeBuildToFile(build);
}

export function parseBikeBuildFromJson(rawJson: string): SavedBikeBuild | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const config = normalizeBikeConfig(parsed.config ?? parsed);
    const name =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? sanitizeBuildName(parsed.name, config)
        : suggestBuildName(config);
    const category = config.category;
    const createdAt = typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now();
    const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now();
    const id = typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id : 'imported_' + Date.now();
    return {
      id,
      name,
      category,
      config,
      createdAt,
      updatedAt,
    };
  } catch {
    return null;
  }
}

export interface SanitizeBikeOwnershipOptions {
  customWheelsets?: Array<{ id: string; chassis: BikeCategory; available?: boolean }>;
  customParts?: DevCustomPartSpec[];
  customBikes?: Array<{
    id: string;
    chassis: BikeCategory;
    available?: boolean;
    compatibleParts?: Record<string, string[]>;
  }>;
  stockBikeOverrides?: Record<
    string,
    { compatibleParts?: Record<string, string[]> }
  >;
  isItemAvailable?: (itemId: string) => boolean;
}

export function resolvePartCatalogItemId(
  partValue: string,
  stockPrefix: string,
  customParts?: DevCustomPartSpec[]
): string {
  if (partValue.startsWith('custom:') && customParts && customParts.length > 0) {
    const rawId = partValue.slice(7);
    const found = customParts.find((cp) => cp.id === rawId);
    if (found) {
      return getCustomPartCatalogId(found);
    }
  }
  return `${stockPrefix}${partValue}`;
}

export function getBikeConfigRequiredItems(
  buildCfg: BikeConfig,
  getItemPrice: (itemId: string) => number,
  ownedItems: string[],
  isDevUser: boolean,
  customParts?: DevCustomPartSpec[]
): Array<{ id: string; price: number }> {
  const ids: string[] = [];
  if (buildCfg.devBikeId) {
    ids.push(`bike:dev:${buildCfg.devBikeId}`);
  } else if (buildCfg.category === 'mtb') {
    ids.push(`bike:${buildCfg.mtbFrameset}`);
  } else if (buildCfg.frameset !== 'custom') {
    ids.push(`bike:${buildCfg.frameset}`);
  }
  if (buildCfg.category === 'mtb') {
    ids.push(
      resolvePartCatalogItemId(buildCfg.mtbFork, 'part:mtb-fork:', customParts),
      `part:mtb-wheelset:${buildCfg.mtbWheelset}`,
      resolvePartCatalogItemId(buildCfg.mtbCrankset, 'part:mtb-crankset:', customParts)
    );
    if (buildCfg.mtbHandlebar !== 'custom') {
      ids.push(resolvePartCatalogItemId(buildCfg.mtbHandlebar, 'part:mtb-handlebar:', customParts));
    }
  } else {
    if (buildCfg.fixieFork && buildCfg.fixieFork !== 'stock') {
      ids.push(resolvePartCatalogItemId(buildCfg.fixieFork, 'part:fixie-fork:', customParts));
    }
    ids.push(
      `part:wheelset:${buildCfg.wheelset}`,
      resolvePartCatalogItemId(buildCfg.crankset, 'part:crankset:', customParts)
    );
    if (buildCfg.handlebar !== 'custom') {
      ids.push(resolvePartCatalogItemId(buildCfg.handlebar, 'part:handlebar:', customParts));
    }
  }
  ids.push(
    resolvePartCatalogItemId(buildCfg.stem, 'part:stem:', customParts),
    resolvePartCatalogItemId(buildCfg.pedalStyle, 'part:pedal:', customParts)
  );
  const toCustomToken = (val: string): string =>
    val.startsWith('custom:') ? val : `custom:${val}`;
  for (const partId of Object.values(buildCfg.customPartIds ?? {})) {
    if (partId) {
      ids.push(resolvePartCatalogItemId(toCustomToken(partId), 'part:custom-part:', customParts));
    }
  }
  for (const partId of buildCfg.extraCustomParts ?? []) {
    if (partId) {
      ids.push(resolvePartCatalogItemId(toCustomToken(partId), 'part:custom-part:', customParts));
    }
  }
  const missing: Array<{ id: string; price: number }> = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const price = getItemPrice(id);
    if (!isDevUser && price > 0 && !ownedItems.includes(id)) {
      missing.push({ id, price });
    }
  }
  return missing;
}

export function sanitizeBikeConfigOwnership(
  config: BikeConfig,
  ownedItems: string[],
  isDevUser: boolean,
  getItemPrice: (id: string) => number,
  options?: SanitizeBikeOwnershipOptions
): BikeConfig {
  let next = cloneBikeConfig(config);
  const isAvail = (itemId: string): boolean =>
    options?.isItemAvailable ? options.isItemAvailable(itemId) : true;

  const normalizedCharVariant = normalizeCharacterVariantId(next.rider?.characterVariant);
  const charFeatId = getCharacterVariantFeatureId(normalizedCharVariant);
  if (charFeatId && !isAvail(charFeatId)) {
    next.rider = {
      ...next.rider,
      characterVariant: 'default',
    };
  } else {
    next.rider = {
      ...next.rider,
      characterVariant: normalizedCharVariant,
    };
  }

  if (isDevUser) return next;

  const isOwnedOrFree = (itemId: string): boolean => {
    const price = getItemPrice(itemId);
    return price <= 0 || ownedItems.includes(itemId);
  };
  const canUse = (itemId: string): boolean => isAvail(itemId) && isOwnedOrFree(itemId);

  const defaults = next.category === 'mtb' ? DEFAULT_MTB_STOCK_CONFIG : DEFAULT_FIXIE_STOCK_CONFIG;

  // Validate / auto-select devBikeId & frameset first so part compatibility matches the chosen frame
  if (next.devBikeId) {
    const devItemId = `bike:dev:${next.devBikeId}`;
    const matchingDev = options?.customBikes?.find(
      (b) => b.id === next.devBikeId && b.chassis === next.category
    );
    const missingFromCatalog = Boolean(options?.customBikes && !matchingDev);
    if (missingFromCatalog || !canUse(devItemId)) {
      next.devBikeId = null;
    }
  }

  const pickBestFrame = (
    currentVal: string,
    stockDefault: string,
    candidates: string[]
  ): string => {
    const availList = candidates.filter((id) => isAvail(`bike:${id}`));
    const pool = availList.length > 0 ? availList : candidates;
    if (pool.includes(currentVal) && isOwnedOrFree(`bike:${currentVal}`)) return currentVal;
    if (pool.includes(stockDefault) && isOwnedOrFree(`bike:${stockDefault}`)) return stockDefault;
    const firstOwned = pool.find((id) => ownedItems.includes(`bike:${id}`));
    if (firstOwned) return firstOwned;
    const firstFree = pool.find((id) => getItemPrice(`bike:${id}`) <= 0);
    if (firstFree) return firstFree;
    return [...pool].sort((a, b) => getItemPrice(`bike:${a}`) - getItemPrice(`bike:${b}`))[0] ?? stockDefault;
  };

  if (!next.devBikeId) {
    if (next.category === 'mtb') {
      const stockMtbIds = MTB_FRAMESETS.map((f) => f.id);
      const currentOk =
        stockMtbIds.includes(next.mtbFrameset) && canUse(`bike:${next.mtbFrameset}`);
      if (!currentOk) {
        // Check if any stock bike is owned or free first; if none, try owned/free dev bike
        const anyUsableStock = stockMtbIds.some((id) => canUse(`bike:${id}`));
        if (anyUsableStock) {
          next.mtbFrameset = pickBestFrame(
            next.mtbFrameset,
            defaults.mtbFrameset,
            stockMtbIds
          ) as BikeConfig['mtbFrameset'];
        } else {
          const usableDev = (options?.customBikes ?? []).find(
            (b) => b.chassis === 'mtb' && canUse(`bike:dev:${b.id}`)
          );
          if (usableDev) {
            next.devBikeId = usableDev.id;
          } else {
            next.mtbFrameset = pickBestFrame(
              next.mtbFrameset,
              defaults.mtbFrameset,
              stockMtbIds
            ) as BikeConfig['mtbFrameset'];
          }
        }
      }
    } else {
      const stockFixieIds = FRAMESETS.map((f) => f.id);
      if (next.frameset === 'custom') {
        if (!isAvail('feature:frame-builder')) {
          next.frameset = pickBestFrame(
            defaults.frameset,
            defaults.frameset,
            stockFixieIds
          ) as BikeConfig['frameset'];
        }
      } else {
        const currentOk =
          stockFixieIds.includes(next.frameset) && canUse(`bike:${next.frameset}`);
        if (!currentOk) {
          const anyUsableStock = stockFixieIds.some((id) => canUse(`bike:${id}`));
          if (anyUsableStock) {
            next.frameset = pickBestFrame(
              next.frameset,
              defaults.frameset,
              stockFixieIds
            ) as BikeConfig['frameset'];
          } else {
            const usableDev = (options?.customBikes ?? []).find(
              (b) => b.chassis === 'fixie' && canUse(`bike:dev:${b.id}`)
            );
            if (usableDev) {
              next.devBikeId = usableDev.id;
            } else {
              next.frameset = pickBestFrame(
                next.frameset,
                defaults.frameset,
                stockFixieIds
              ) as BikeConfig['frameset'];
            }
          }
        }
      }
    }
  }

  const activeBikeProfile = next.devBikeId
    ? options?.customBikes?.find((b) => b.id === next.devBikeId)
    : next.category === 'mtb'
    ? options?.stockBikeOverrides?.[next.mtbFrameset]
    : next.frameset !== 'custom'
    ? options?.stockBikeOverrides?.[next.frameset]
    : undefined;

  const isCompatibleWithActive = (compatKey: string | undefined, partId: string): boolean => {
    if (!compatKey || !activeBikeProfile?.compatibleParts) return true;
    const allowed = activeBikeProfile.compatibleParts[compatKey];
    if (!Array.isArray(allowed)) return true;
    if (allowed.length === 0) return false;
    if (allowed.includes(partId)) return true;
    if (partId.startsWith('custom:')) {
      const stockCounts: Record<string, number> = {
        wheelsets: next.category === 'mtb' ? MTB_WHEELSETS.length : WHEELSETS.length,
        cranksets: next.category === 'mtb' ? MTB_CRANKSETS.length : CRANKSETS.length,
        handlebars: next.category === 'mtb' ? MTB_HANDLEBARS.length : HANDLEBARS.length,
        forks: next.category === 'mtb' ? MTB_FORKS.length : 1,
        stems: STEMS.length,
        pedals: PEDAL_STYLES.length,
      };
      const count = stockCounts[compatKey];
      if (count !== undefined && allowed.length >= count) return true;
    }
    return false;
  };

  const resolvePartSlot = (
    currentVal: string,
    stockDefault: string,
    candidates: string[],
    toItemId: (val: string) => string,
    compatKey?: string
  ): string => {
    const compatPool = candidates.filter((id) => isCompatibleWithActive(compatKey, id));
    const basePool = compatPool.length > 0 ? compatPool : candidates;
    const availPool = basePool.filter((id) => isAvail(toItemId(id)));
    const pool = availPool.length > 0 ? availPool : basePool;

    if (pool.includes(currentVal) && isOwnedOrFree(toItemId(currentVal))) {
      return currentVal;
    }
    if (pool.includes(stockDefault) && isOwnedOrFree(toItemId(stockDefault))) {
      return stockDefault;
    }
    const firstOwned = pool.find((id) => ownedItems.includes(toItemId(id)));
    if (firstOwned) return firstOwned;
    const firstFree = pool.find((id) => getItemPrice(toItemId(id)) <= 0);
    if (firstFree) return firstFree;
    return (
      [...pool].sort((a, b) => getItemPrice(toItemId(a)) - getItemPrice(toItemId(b)))[0] ??
      stockDefault
    );
  };

  const customWsForChassis = (options?.customWheelsets ?? [])
    .filter((ws) => ws.chassis === next.category && ws.available !== false)
    .map((ws) => `custom:${ws.id}`);

  const customPartsList = options?.customParts ?? [];
  const customPartIdsFor = (category: DevCustomPartSpec['category']): `custom:${string}`[] =>
    customPartsList
      .filter(
        (cp) =>
          cp.category === category &&
          cp.available !== false &&
          (cp.chassis === next.category || cp.chassis === 'all')
      )
      .map((cp) => `custom:${cp.id}` as `custom:${string}`);

  if (next.category === 'mtb') {
    next.mtbFork = resolvePartSlot(
      next.mtbFork,
      defaults.mtbFork,
      [...MTB_FORKS.map((f) => f.id), ...customPartIdsFor('fork')],
      (id) => resolvePartCatalogItemId(id, 'part:mtb-fork:', customPartsList),
      'forks'
    ) as BikeConfig['mtbFork'];

    next.mtbWheelset = resolvePartSlot(
      next.mtbWheelset,
      defaults.mtbWheelset,
      [...MTB_WHEELSETS.map((w) => w.id), ...customWsForChassis],
      (id) => `part:mtb-wheelset:${id}`,
      'wheelsets'
    ) as BikeConfig['mtbWheelset'];

    next.mtbCrankset = resolvePartSlot(
      next.mtbCrankset,
      defaults.mtbCrankset,
      [...MTB_CRANKSETS.map((c) => c.id), ...customPartIdsFor('crankset')],
      (id) => resolvePartCatalogItemId(id, 'part:mtb-crankset:', customPartsList),
      'cranksets'
    ) as BikeConfig['mtbCrankset'];

    const mtbBarCandidates = [...MTB_HANDLEBARS.map((h) => h.id), ...customPartIdsFor('handlebar')];
    if (next.mtbHandlebar === 'custom' && isAvail('feature:handlebar-maker')) {
      // keep custom 3D bar when maker is available
    } else {
      next.mtbHandlebar = resolvePartSlot(
        next.mtbHandlebar,
        defaults.mtbHandlebar,
        mtbBarCandidates,
        (id) => resolvePartCatalogItemId(id, 'part:mtb-handlebar:', customPartsList),
        'handlebars'
      ) as BikeConfig['mtbHandlebar'];
    }
  } else {
    next.fixieFork = resolvePartSlot(
      next.fixieFork ?? 'stock',
      'stock',
      ['stock', ...customPartIdsFor('fork')],
      (id) => resolvePartCatalogItemId(id, 'part:fixie-fork:', customPartsList),
      'forks'
    ) as BikeConfig['fixieFork'];

    next.wheelset = resolvePartSlot(
      next.wheelset,
      defaults.wheelset,
      [...WHEELSETS.map((w) => w.id), ...customWsForChassis],
      (id) => `part:wheelset:${id}`,
      'wheelsets'
    ) as BikeConfig['wheelset'];

    next.crankset = resolvePartSlot(
      next.crankset,
      defaults.crankset,
      [...CRANKSETS.map((c) => c.id), ...customPartIdsFor('crankset')],
      (id) => resolvePartCatalogItemId(id, 'part:crankset:', customPartsList),
      'cranksets'
    ) as BikeConfig['crankset'];

    const fixieBarCandidates = [...HANDLEBARS.map((h) => h.id), ...customPartIdsFor('handlebar')];
    if (next.handlebar === 'custom' && isAvail('feature:handlebar-maker')) {
      // keep custom 3D bar when maker is available
    } else {
      next.handlebar = resolvePartSlot(
        next.handlebar,
        defaults.handlebar,
        fixieBarCandidates,
        (id) => resolvePartCatalogItemId(id, 'part:handlebar:', customPartsList),
        'handlebars'
      ) as BikeConfig['handlebar'];
    }
  }

  next.stem = resolvePartSlot(
    next.stem,
    defaults.stem,
    [...STEMS.map((s) => s.id), ...customPartIdsFor('stem')],
    (id) => resolvePartCatalogItemId(id, 'part:stem:', customPartsList),
    'stems'
  ) as BikeConfig['stem'];

  next.pedalStyle = resolvePartSlot(
    next.pedalStyle,
    defaults.pedalStyle,
    [...PEDAL_STYLES.map((p) => p.id), ...customPartIdsFor('pedals')],
    (id) => resolvePartCatalogItemId(id, 'part:pedal:', customPartsList),
    'pedals'
  ) as BikeConfig['pedalStyle'];

  next.tireStyle = resolvePartSlot(
    next.tireStyle,
    defaults.tireStyle,
    TIRE_STYLES.map((t) => t.id),
    (id) => `part:tire:${id}`,
    'tireStyles'
  ) as BikeConfig['tireStyle'];

  if (next.category === 'mtb') {
    next.mtbWheelSize = resolvePartSlot(
      next.mtbWheelSize,
      defaults.mtbWheelSize,
      MTB_WHEEL_SIZES.map((s) => s.id),
      (id) => `part:mtb-wheelsize:${id}`,
      'wheelSizes'
    ) as BikeConfig['mtbWheelSize'];
  } else {
    next.gearRatioId = resolvePartSlot(
      next.gearRatioId,
      defaults.gearRatioId,
      GEAR_RATIOS.map((g) => g.id),
      (id) => `part:gear-ratio:${id}`,
      'gearRatios'
    );
  }

  if (options?.customParts) {
    const stripCustom = (val: string): string =>
      val.startsWith('custom:') ? val.slice(7) : val;
    const cleanSlotMap: Partial<Record<string, string>> = {};
    for (const [slotKey, partId] of Object.entries(next.customPartIds ?? {})) {
      if (!partId) continue;
      const rawId = stripCustom(partId);
      const cp = customPartsList.find((p) => p.id === rawId);
      if (!cp || cp.category !== 'part') continue;
      if (cp.chassis !== 'all' && cp.chassis !== next.category) continue;
      const catId = getCustomPartCatalogId(cp);
      if (!isCompatibleWithActive('customParts', `custom:${rawId}`)) continue;
      if (!canUse(catId)) continue;
      cleanSlotMap[slotKey] = partId;
    }
    next.customPartIds = cleanSlotMap;

    next.extraCustomParts = (next.extraCustomParts ?? []).filter((partId) => {
      const rawId = stripCustom(partId);
      const cp = customPartsList.find((p) => p.id === rawId);
      if (!cp || cp.category !== 'part') return false;
      if (cp.chassis !== 'all' && cp.chassis !== next.category) return false;
      const catId = getCustomPartCatalogId(cp);
      return isCompatibleWithActive('customParts', `custom:${rawId}`) && canUse(catId);
    });
  }

  next = clampBikeConfigToDevCompatibility(next, activeBikeProfile as any);

  return next;
}


