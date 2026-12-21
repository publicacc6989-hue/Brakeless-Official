/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountAuthModal } from './components/AccountAuthModal';
import { BikeCustomizerModal } from './components/BikeCustomizerModal';
import { BikeLoadingScreen } from './components/BikeLoadingScreen';
import { DevChangelogModal } from './components/DevChangelogModal';
import { DeveloperStudioModal } from './components/DeveloperStudioModal';
import { DevNoticeModal } from './components/DevNoticeModal';
import { DevSecondCodeModal } from './components/DevSecondCodeModal';
import { DevUpdateLoadingScreen } from './components/DevUpdateLoadingScreen';
import { DragSprintQueueModal } from './components/DragSprintQueueModal';
import { FrameBuilderModal } from './components/FrameBuilderModal';
import { GameHud } from './components/GameHud';
import { HandlebarBuilderModal } from './components/HandlebarBuilderModal';
import {
  JoinAssetDownloadModal,
  type JoinAssetSyncPhase,
  type JoinCloudSyncState,
} from './components/JoinAssetDownloadModal';
import { MaintenanceWaitingScreen } from './components/MaintenanceWaitingScreen';
import { MapLoadingScreen } from './components/MapLoadingScreen';
import { MontageStudio } from './components/MontageStudio';
import { GameOverModal, PauseModal } from './components/PauseGameOverModal';
import { PortraitOverlay } from './components/PortraitOverlay';
import { SettingsModal } from './components/SettingsModal';
import { StartupLoadingScreen } from './components/StartupLoadingScreen';
import { StatsModal } from './components/StatsModal';
import { TitleMenu } from './components/TitleMenu';
import { MultiplayerModal } from './components/MultiplayerModal';
import { MultiplayerChatHud } from './components/MultiplayerChatHud';
import {
  clampMultiplayerLodDistanceM,
  extractBikeAppearance,
  type MultiplayerChatMessage,
  type MultiplayerRoomDetail,
  type MultiplayerRoomSummary,
} from './game/multiplayerTypes';
import {
  formatCloudSyncError,
  getCloudAdminEmail,
  isCloudAdminUser,
  isFirebaseConfigured,
  isFirestoreQuotaError,
  refreshCloudAdminStatus,
  signInWithGooglePopup,
  subscribeCloudAuth,
  type CloudUser,
} from './firebase';
import type {
  AccountBackupPayload,
  BetaStatusSnapshot,
  DsLeaderboardEntry,
  PlayerAccountPublic,
} from './game/accountTypes';
import {
  areBikeConfigsEqual,
  cloneBikeConfig,
  createDefaultCategoryBuilds,
  createDefaultSavedBuilds,
  createSavedBuild,
  deleteSavedBuild,
  findMatchingSavedBuild,
  getBikeConfigRequiredItems,
  getSavedBuildLoadability,
  normalizeBikeConfig,
  normalizeCategoryBuilds,
  normalizeSavedBuilds,
  renameSavedBuild,
  sanitizeBikeConfigOwnership,
  STORAGE_CATEGORY_BUILDS_KEY,
  STORAGE_SAVED_BUILDS_KEY,
  STORAGE_STOCK_MIGRATION_V2,
  updateSavedBuild,
  type CategoryBikeBuilds,
  type SavedBikeBuild,
} from './game/bikeBuilds';
import {
  ensureBikeAssetsLoaded,
  getLiveBikeAssetLoadingSnapshot,
  subscribeBikeAssetLoading,
  type BikeAssetLoadingSnapshot,
} from './game/bikeLoading';
import { clampMtbCogIndex, getMtbCogTeeth } from './game/chainMath';
import { preloadCockpitModels } from './game/cockpitModels';
import {
  hydrateDevStudioFromLocalCache,
  loadFullDevStudioBackupFromFirestore,
  loadPendingPlayerCloudSave,
  loadPlayerSaveFromFirestore,
  loadPublicDevStudioFromFirestore,
  mergePlayerSaveData,
  savePendingPlayerCloudSave,
  savePlayerSaveToFirestore,
  syncDevStudioToFirestore,
  syncLeaderboardEntryToFirestore,
  wipeUploadedMeshesInFirestore,
  type PlayerCloudSavePayload,
} from './game/cloudSync';
import {
  createDefaultMaintenanceState,
  normalizeMaintenanceState,
  shouldShowMaintenanceOverlay,
  shouldWipeLocalMeshesForEpoch,
  STORAGE_MESH_RESET_EPOCH_KEY,
  type MaintenanceHoldState,
} from './game/maintenanceTypes';
import {
  cacheAllUploadedAssetsToLocal,
  clearLocalAssetCache,
  getLocalAssetCacheStats,
  onLocalAssetSyncProgress,
  type LocalAssetBlobSyncResult,
  type LocalAssetCacheStats,
  type LocalAssetSyncProgress,
} from './game/localAssetCache';
import {
  hasAcknowledgedDevNotice,
  markDevNoticeAcknowledged,
} from './game/devNoticeI18n';
import {
  loadCustomFrames,
  saveCustomFrames,
  type CustomFrameDesign,
} from './game/customFrames';
import {
  loadCustomHandlebars,
  saveCustomHandlebars,
  type CustomHandlebarDesign,
} from './game/customHandlebars';
import { registerAutoRigCharacters } from './game/customCharacterRig';
import {
  clearDevImportedPartLoadErrors,
  clearMissingAssetUrlCache,
  setRegisteredDevBikeProfiles,
} from './game/devCustomModels';
import {
  applyDevBikeToBikeConfig,
  createDefaultDevStudioState,
  isCatalogItemAvailableForUser,
  isDeveloperAccount,
  normalizeDevTypographyConfig,
  resolveCatalogItemPrice,
  toPublicDevState,
} from './game/devStudioMath';
import {
  DEV_UPDATE_LOADING_MIN_MS,
  type DevPublicState,
  type DevStudioState,
} from './game/devStudioTypes';
import {
  loadActiveDeviceSession,
  markDeviceSessionSignedOut,
  saveActiveDeviceSession,
} from './game/deviceAccountStorage';
import { normalizeTimeMinutes, SPEED_CALIBRATION_RATIO } from './game/environmentMath';
import { FixedGearEngine } from './game/FixedGearEngine';
import {
  beginFullscreenPopupGuard,
  clearFullscreenPopupGuard,
  enterFullscreenLandscape,
  exitFullscreenLandscape,
  isFullscreenActive,
  isMobileOrTouchDevice,
  setDesiredFullscreen,
  shouldAutoEnterFullscreen,
  shouldShowPortraitRotateOverlay,
  triggerProtectedDownload,
} from './game/fullscreen';
import {
  getCachedJayJoGlb,
  getJayJoGlbLoadProgress,
  loadJayJoGlb,
  onJayJoGlbProgress,
  onJayJoGlbReady,
} from './game/jayjoCharacterGlb';
import {
  clampLcg3LodDistance,
  clampLcg3RenderDistance,
  normalizeLcg3LodMode,
} from './game/lcg3OcclusionMath';
import { getMapLoadingProfile } from './game/mapLoadingProfile';
import {
  clampFreecamSpeed,
  clampMontageDof,
  clampMontageTimestamp,
  clampMontageTotalDuration,
  sortMontageKeyframes,
  type MontageKeyframe,
  type MontagePortraitResolution,
} from './game/montageMath';
import type { MontageRecordingResult } from './game/montageRecorder';
import { preloadMtbModels } from './game/mtbModels';
import { DragMultiplayerClient, type DragRivalProfile } from './game/multiplayerClient';
import {
  allocateSkillPoint,
  awardProgressionFromRun,
  DEFAULT_PLAYER_PROGRESSION,
  getRankTier,
  mergePlayerProgressionData,
  normalizePlayerProgression,
  purchaseCatalogItem,
  respecPlayerSkills,
  type PlayerProgression,
  type SkillKey,
} from './game/playerStats';
import {
  clampGameplayClipDuration,
  normalizeReplayTrimRange,
  type GameplayReplayClip,
} from './game/replayMath';
import {
  clampChestMountFov,
  clampFirstPersonFov,
  clampShadowDistance,
} from './game/rideMath';
import {
  CameraPreset,
  type CharacterVariantId,
  DEFAULT_BIKE_CONFIG,
  DEFAULT_SETTINGS,
  FreecamControlKey,
  MAPS,
  getCharacterVariantOption,
  normalizeCharacterVariantId,
  type BikeCategory,
  type BikeConfig,
  type GamePhase,
  type GameSettings,
  type HudTelemetry,
  type MenuModal,
  type RunSummary,
} from './game/types';

type CustomizerCamMode = 'orbit' | 'freecam';
type ReplayRecordState = 'idle' | 'armed' | 'recording';
interface AccountAuthResult {
  token: string;
  account: PlayerAccountPublic;
  accountBackup?: AccountBackupPayload;
  betaStatus: BetaStatusSnapshot;
  isNewSignup: boolean;
}

const STORAGE_BIKE_KEY = 'apex_fixed_bike_v1';
const STORAGE_SETTINGS_KEY = 'apex_fixed_settings_v1';
const STORAGE_BEST_KEY = 'apex_fixed_best_v1';
const STORAGE_PROGRESSION_KEY = 'apex_fixed_progression_v1';
const STORAGE_LAST_USERNAME_KEY = 'apex_fixed_last_username_v1';
const STORAGE_SESSION_TOKEN_KEY = 'apex_fixed_session_token_v1';
const STORAGE_LOCAL_MUTATION_KEY = 'apex_fixed_local_mutation_v1';

function loadStoredJson<T extends object>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return {
      ...fallback,
      ...JSON.parse(raw),
    };
  } catch {
    return fallback;
  }
}

function loadCategoryBuildsAndMigrate(settings: GameSettings): {
  activeConfig: BikeConfig;
  categoryBuilds: CategoryBikeBuilds;
  savedBuilds: SavedBikeBuild[];
} {
  const defaultCategoryBuilds = createDefaultCategoryBuilds();
  const defaultSaved = createDefaultSavedBuilds();
  try {
    if (window.localStorage.getItem(STORAGE_STOCK_MIGRATION_V2) !== '1') {
      let existingSaved: SavedBikeBuild[] = [];
      try {
        const rawSaved = window.localStorage.getItem(STORAGE_SAVED_BUILDS_KEY);
        if (rawSaved !== null) {
          existingSaved = normalizeSavedBuilds(JSON.parse(rawSaved));
        }
      } catch {
        existingSaved = [];
      }
      const customOnly = existingSaved.filter(
        (b) => b.id !== 'preset-fixie-track' && b.id !== 'preset-mtb-crit'
      );
      const nextSaved = [...defaultSaved, ...customOnly];
      const activeConfig =
        settings.mapId === 'philippines-race'
          ? cloneBikeConfig(defaultCategoryBuilds.mtb)
          : cloneBikeConfig(defaultCategoryBuilds.fixie);
      window.localStorage.setItem(STORAGE_SAVED_BUILDS_KEY, JSON.stringify(nextSaved));
      window.localStorage.setItem(
        STORAGE_CATEGORY_BUILDS_KEY,
        JSON.stringify(defaultCategoryBuilds)
      );
      window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(activeConfig));
      window.localStorage.setItem(STORAGE_STOCK_MIGRATION_V2, '1');
      return {
        activeConfig,
        categoryBuilds: defaultCategoryBuilds,
        savedBuilds: nextSaved,
      };
    }

    let categoryBuilds = defaultCategoryBuilds;
    const rawCat = window.localStorage.getItem(STORAGE_CATEGORY_BUILDS_KEY);
    if (rawCat) {
      categoryBuilds = normalizeCategoryBuilds(JSON.parse(rawCat));
    }

    const normalizedActive = normalizeBikeConfig(loadStoredJson(STORAGE_BIKE_KEY, DEFAULT_BIKE_CONFIG));
    categoryBuilds = {
      ...categoryBuilds,
      [normalizedActive.category]: cloneBikeConfig(normalizedActive),
    };
    const activeConfig =
      settings.mapId === 'philippines-race' && normalizedActive.category !== 'mtb'
        ? cloneBikeConfig(categoryBuilds.mtb)
        : settings.mapId === 'drag-sprint' && normalizedActive.category !== 'fixie'
        ? cloneBikeConfig(categoryBuilds.fixie)
        : normalizedActive;

    let savedBuilds = defaultSaved;
    const rawSaved = window.localStorage.getItem(STORAGE_SAVED_BUILDS_KEY);
    if (rawSaved === null) {
      window.localStorage.setItem(STORAGE_SAVED_BUILDS_KEY, JSON.stringify(defaultSaved));
    } else {
      savedBuilds = normalizeSavedBuilds(JSON.parse(rawSaved));
    }
    return {
      activeConfig,
      categoryBuilds,
      savedBuilds,
    };
  } catch {
    return {
      activeConfig:
        settings.mapId === 'philippines-race'
          ? cloneBikeConfig(defaultCategoryBuilds.mtb)
          : cloneBikeConfig(defaultCategoryBuilds.fixie),
      categoryBuilds: defaultCategoryBuilds,
      savedBuilds: defaultSaved,
    };
  }
}

function loadNormalizedSettings(): GameSettings {
  const raw = loadStoredJson<Record<string, unknown>>(
    STORAGE_SETTINGS_KEY,
    DEFAULT_SETTINGS as unknown as Record<string, unknown>
  );
  const validCameras = new Set([
    'chase',
    'low',
    'side',
    'cockpit',
    'chest',
    'firstperson',
    'orbit',
    'freecam',
  ]);
  const rawMapId = raw.mapId === 'japan-city' ? 'alleycat' : (raw.mapId as GameSettings['mapId']);
  const mapId = MAPS.some((m) => m.id === rawMapId) ? rawMapId : DEFAULT_SETTINGS.mapId;
  const cameraPreset = validCameras.has(String(raw.cameraPreset))
    ? (raw.cameraPreset as CameraPreset)
    : DEFAULT_SETTINGS.cameraPreset;
  const fpsTarget = new Set([0, 75, 90, 120]).has(Number(raw.fpsTarget))
    ? (Number(raw.fpsTarget) as GameSettings['fpsTarget'])
    : raw.fpsLock60
    ? 75
    : DEFAULT_SETTINGS.fpsTarget;
  const weather = new Set(['clear', 'sunny-hot', 'rain', 'windy']).has(String(raw.weather))
    ? (raw.weather as GameSettings['weather'])
    : DEFAULT_SETTINGS.weather;
  const timeMinutes = normalizeTimeMinutes(
    Number(raw.timeMinutes ?? DEFAULT_SETTINGS.timeMinutes)
  );
  const firstPersonFov = clampFirstPersonFov(
    Number(raw.firstPersonFov ?? DEFAULT_SETTINGS.firstPersonFov)
  );
  const chestMountFov = clampChestMountFov(
    Number(raw.chestMountFov ?? DEFAULT_SETTINGS.chestMountFov)
  );
  const freecamSpeed = clampFreecamSpeed(
    Number(raw.freecamSpeed ?? DEFAULT_SETTINGS.freecamSpeed)
  );
  const renderDistance = clampLcg3RenderDistance(
    Number(raw.renderDistance ?? DEFAULT_SETTINGS.renderDistance)
  );
  const lcg3LodMode = normalizeLcg3LodMode(
    (raw.lcg3LodMode as GameSettings['lcg3LodMode']) ?? DEFAULT_SETTINGS.lcg3LodMode
  );
  const lcg3LodDistance = clampLcg3LodDistance(
    Number(raw.lcg3LodDistance ?? DEFAULT_SETTINGS.lcg3LodDistance)
  );
  const rawShadowQuality = String(raw.shadowQuality ?? '');
  const shadowQuality = (
    rawShadowQuality === 'off' ||
    rawShadowQuality === 'low' ||
    rawShadowQuality === 'medium' ||
    rawShadowQuality === 'high'
      ? rawShadowQuality
      : raw.shadowsEnabled === true
      ? DEFAULT_SETTINGS.shadowQuality ?? 'medium'
      : 'off'
  ) as NonNullable<GameSettings['shadowQuality']>;
  const shadowsEnabled =
    shadowQuality !== 'off' && Boolean(raw.shadowsEnabled ?? DEFAULT_SETTINGS.shadowsEnabled);
  const shadowDistance = clampShadowDistance(
    Number(raw.shadowDistance ?? DEFAULT_SETTINGS.shadowDistance)
  );
  const rawParticlesQuality = String(raw.particlesQuality ?? '');
  const particlesQuality = (
    rawParticlesQuality === 'low' ||
    rawParticlesQuality === 'medium' ||
    rawParticlesQuality === 'high'
      ? rawParticlesQuality
      : DEFAULT_SETTINGS.particlesQuality ?? 'high'
  ) as NonNullable<GameSettings['particlesQuality']>;
  const cloudsEnabled = Boolean(raw.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true);
  const rawAniso = Number(raw.anisotropyLevel ?? DEFAULT_SETTINGS.anisotropyLevel ?? 4);
  const anisotropyLevel = ([1, 2, 4, 8].includes(rawAniso) ? rawAniso : 4) as 1 | 2 | 4 | 8;
  const rawRenderScale = Number(raw.renderScale ?? DEFAULT_SETTINGS.renderScale ?? 1.0);
  const renderScale = Number.isFinite(rawRenderScale)
    ? Math.min(1, Math.max(0.6, Math.round(rawRenderScale * 20) / 20))
    : 1.0;
  const cityGraphicsEnabled = Boolean(
    raw.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false
  );
  const bloomEnabled = Boolean(raw.bloomEnabled ?? DEFAULT_SETTINGS.bloomEnabled ?? true);
  const rawBloomStrength = Number(raw.bloomStrength ?? DEFAULT_SETTINGS.bloomStrength ?? 0.35);
  const bloomStrength = Number.isFinite(rawBloomStrength)
    ? Math.min(1.5, Math.max(0, rawBloomStrength))
    : 0.35;
  const sunraysEnabled = Boolean(raw.sunraysEnabled ?? DEFAULT_SETTINGS.sunraysEnabled ?? true);
  const dofEnabled = Boolean(raw.dofEnabled ?? DEFAULT_SETTINGS.dofEnabled ?? true);
  const reflectionsEnabled = Boolean(
    raw.reflectionsEnabled ?? DEFAULT_SETTINGS.reflectionsEnabled ?? true
  );
  const multiplayerLodDistanceM = clampMultiplayerLodDistanceM(
    raw.multiplayerLodDistanceM,
    DEFAULT_SETTINGS.multiplayerLodDistanceM ?? 42
  );
  const infiniteStamina = Boolean(raw.infiniteStamina ?? DEFAULT_SETTINGS.infiniteStamina);
  const disableTraffic = Boolean(raw.disableTraffic ?? DEFAULT_SETTINGS.disableTraffic);

  return {
    ...DEFAULT_SETTINGS,
    ...(raw as Partial<GameSettings>),
    mapId,
    cameraPreset,
    fpsTarget,
    weather,
    timeMinutes,
    firstPersonFov,
    chestMountFov,
    freecamSpeed,
    renderDistance,
    lcg3LodMode,
    lcg3LodDistance,
    multiplayerLodDistanceM,
    shadowsEnabled,
    shadowQuality,
    shadowDistance,
    particlesQuality,
    cloudsEnabled,
    anisotropyLevel,
    renderScale,
    cityGraphicsEnabled,
    bloomEnabled,
    bloomStrength,
    sunraysEnabled,
    dofEnabled,
    reflectionsEnabled,
    infiniteStamina,
    disableTraffic,
  };
}

function loadNormalizedProgression(): PlayerProgression {
  try {
    const raw = window.localStorage.getItem(STORAGE_PROGRESSION_KEY);
    if (!raw) return DEFAULT_PLAYER_PROGRESSION;
    return normalizePlayerProgression(JSON.parse(raw));
  } catch {
    return DEFAULT_PLAYER_PROGRESSION;
  }
}

function sanitizeConfigWithPublicState(
  config: BikeConfig,
  prog: PlayerProgression,
  acct: PlayerAccountPublic | null,
  pubState: DevPublicState | null
): BikeConfig {
  const isDev = isDeveloperAccount(acct);
  const avail = pubState?.availability;
  const pricing = pubState?.pricing;
  return sanitizeBikeConfigOwnership(
    config,
    prog.ownedItems,
    isDev,
    (id) => resolveCatalogItemPrice(pricing, id),
    {
      customWheelsets: pubState?.customWheelsets ?? [],
      customParts: pubState?.customParts ?? [],
      customBikes: pubState?.customBikes ?? [],
      stockBikeOverrides: pubState?.stockBikeOverrides ?? {},
      isItemAvailable: (id) =>
        isCatalogItemAvailableForUser(avail, id, isDev, !id.startsWith('bike:dev:')),
    }
  );
}

export default function App() {
  const mainRef = useRef<HTMLElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const devFpsRef = useRef<HTMLSpanElement | null>(null);
  const lastDevFpsRef = useRef<number | null>(null);
  const engineRef = useRef<FixedGearEngine | null>(null);
  const bikeEngineSyncRafRef = useRef<number>(0);
  const inputRef = useRef<FixedGearEngine['input'] | null>(null);
  const mpClientRef = useRef<DragMultiplayerClient | null>(null);
  const isAutostartRef = useRef(
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1'
  );
  const initialDeviceSessionRef = useRef(loadActiveDeviceSession());
  const initialHydratedAccount =
    initialDeviceSessionRef.current?.autoLogin && !isAutostartRef.current
      ? initialDeviceSessionRef.current
      : null;

  const [devPublicState, setDevPublicState] = useState<DevPublicState>(() =>
    toPublicDevState(createDefaultDevStudioState())
  );
  const devPublicStateRef = useRef(devPublicState);
  const [localSyncProgress, setLocalSyncProgress] = useState<LocalAssetSyncProgress | null>(null);

  useEffect(() => {
    return onLocalAssetSyncProgress((p) => {
      setLocalSyncProgress(p);
    });
  }, []);

  const [settings, setSettings] = useState<GameSettings>(() => loadNormalizedSettings());
  const [progression, setProgression] = useState<PlayerProgression>(() =>
    initialHydratedAccount?.account.progression
      ? normalizePlayerProgression(initialHydratedAccount.account.progression)
      : loadNormalizedProgression()
  );
  const progressionRef = useRef(progression);

  const initialBootstrapRef = useRef<{
    activeConfig: BikeConfig;
    categoryBuilds: CategoryBikeBuilds;
    savedBuilds: SavedBikeBuild[];
  } | null>(null);
  if (!initialBootstrapRef.current) {
    initialBootstrapRef.current = loadCategoryBuildsAndMigrate(settings);
  }

  const [bikeConfig, setBikeConfig] = useState<BikeConfig>(() =>
    sanitizeConfigWithPublicState(
      initialHydratedAccount?.account.bikeConfig
        ? normalizeBikeConfig(initialHydratedAccount.account.bikeConfig)
        : initialBootstrapRef.current!.activeConfig,
      progressionRef.current,
      initialHydratedAccount?.account ?? null,
      devPublicStateRef.current
    )
  );
  const bikeConfigRef = useRef(bikeConfig);

  const categoryBuildsRef = useRef<CategoryBikeBuilds>(
    (() => {
      const rawCats = initialHydratedAccount?.account.categoryBuilds
        ? normalizeCategoryBuilds(initialHydratedAccount.account.categoryBuilds)
        : initialBootstrapRef.current!.categoryBuilds;
      const acct = initialHydratedAccount?.account ?? null;
      return {
        fixie: sanitizeConfigWithPublicState(
          rawCats.fixie,
          progressionRef.current,
          acct,
          devPublicStateRef.current
        ),
        mtb: sanitizeConfigWithPublicState(
          rawCats.mtb,
          progressionRef.current,
          acct,
          devPublicStateRef.current
        ),
      };
    })()
  );

  const [bestScore, setBestScore] = useState<number>(() => {
    const acctBest = initialHydratedAccount?.account.bestScore ?? 0;
    try {
      const localBest = Number(window.localStorage.getItem(STORAGE_BEST_KEY) || '0') || 0;
      return Math.max(localBest, acctBest);
    } catch {
      return acctBest;
    }
  });
  const [savedBuilds, setSavedBuilds] = useState<SavedBikeBuild[]>(
    () => initialBootstrapRef.current!.savedBuilds
  );
  const savedBuildsRef = useRef(savedBuilds);
  savedBuildsRef.current = savedBuilds;

  const [activeSavedBuildId, setActiveSavedBuildId] = useState<string | null>(null);
  const [customFrames, setCustomFrames] = useState<CustomFrameDesign[]>(() => loadCustomFrames());
  const customFramesRef = useRef(customFrames);
  customFramesRef.current = customFrames;

  const [customHandlebars, setCustomHandlebars] = useState<CustomHandlebarDesign[]>(() =>
    loadCustomHandlebars()
  );
  const customHandlebarsRef = useRef(customHandlebars);
  customHandlebarsRef.current = customHandlebars;

  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;
  const settingsRef = useRef(settings);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [menuModal, setMenuModal] = useState<MenuModal>('none');
  const [frameBuilderInitialPart, setFrameBuilderInitialPart] = useState<'frame' | 'stem'>('frame');
  const frameBuilderOriginRef = useRef<'none' | 'customize'>('none');
  const [customizerCamMode, setCustomizerCamMode] = useState<CustomizerCamMode>('orbit');
  const [activeCogIndex, setActiveCogIndex] = useState(4);
  const [targetCogIndex, setTargetCogIndex] = useState(4);
  const [standSpinning, setStandSpinning] = useState(false);

  const [montageOpen, setMontageOpen] = useState(false);
  const [montageKeyframes, setMontageKeyframes] = useState<MontageKeyframe[]>([]);
  const [montageTotalDurationSec, setMontageTotalDurationSec] = useState(8);
  const [montagePlayheadSec, setMontagePlayheadSec] = useState(0);
  const [montageSelectedKfId, setMontageSelectedKfId] = useState<string | null>(null);
  const [montageRiderHidden, setMontageRiderHidden] = useState(false);
  const montageRiderHiddenRef = useRef(false);
  const montagePhaseRef = useRef(phase);
  montagePhaseRef.current = phase;
  const montageMenuModalRef = useRef(menuModal);
  montageMenuModalRef.current = menuModal;
  const [montagePortrait, setMontagePortrait] = useState(false);
  const [montagePortraitResolution, setMontagePortraitResolution] =
    useState<MontagePortraitResolution>('1080x1920');
  const [freecamDofVal, setFreecamDofVal] = useState(0);
  const [freecamTiltVal, setFreecamTiltVal] = useState(0);
  const [freecamFollowBike, setFreecamFollowBike] = useState(false);
  const [montagePreviewing, setMontagePreviewing] = useState(false);
  const [montagePreviewTime, setMontagePreviewTime] = useState(0);
  const [montageRecording, setMontageRecording] = useState(false);
  const [montageRecordProgress, setMontageRecordProgress] = useState(0);
  const [montageRecordTime, setMontageRecordTime] = useState(0);
  const [montageRecordTotal, setMontageRecordTotal] = useState(0);
  const [montageLastExport, setMontageLastExport] = useState<{
    url: string;
    filename: string;
    result: MontageRecordingResult;
  } | null>(null);
  const [montageError, setMontageError] = useState<string | null>(null);
  const montageExportUrlRef = useRef<string | null>(null);

  const [replayClipDurationSec, setReplayClipDurationSec] = useState(15);
  const [replayRecordState, setReplayRecordState] = useState<ReplayRecordState>('idle');
  const [replayRecordElapsedSec, setReplayRecordElapsedSec] = useState(0);
  const [replayRecordMaxSec, setReplayRecordMaxSec] = useState(15);
  const [recordedClip, setRecordedClip] = useState<GameplayReplayClip | null>(null);
  const [replayFinishNotice, setReplayFinishNotice] = useState<{
    id: string;
    durationSec: number;
  } | null>(null);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayTimeSec, setReplayTimeSec] = useState(0);
  const [replayDurationSec, setReplayDurationSec] = useState(0);
  const [replayTrimStartSec, setReplayTrimStartSec] = useState(0);
  const [replayTrimEndSec, setReplayTrimEndSec] = useState(0);
  const [replayLoop, setReplayLoop] = useState(true);
  const preReplayCameraPresetRef = useRef<CameraPreset | null>(null);
  const replayNoticeTimerRef = useRef<number | null>(null);

  const [summary, setSummary] = useState<
    | (RunSummary & {
        rankPointsEarned?: number;
        skillPointsEarned?: number;
        cashEarned?: number;
        rankedUp?: boolean;
        newRankName?: string;
      })
    | null
  >(null);
  const [loadingProgress01, setLoadingProgress01] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState('');
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const [bikeLoadRetryNonce, setBikeLoadRetryNonce] = useState(0);
  const [bikeLoadError, setBikeLoadError] = useState<string | null>(null);
  const [engineInitError, setEngineInitError] = useState<string | null>(null);

  const [previewBikeConfig, setPreviewBikeConfig] = useState<BikeConfig | null>(null);
  const [devProfilesRev, setDevProfilesRev] = useState(0);
  const [dismissedFailedMeshKey, setDismissedFailedMeshKey] = useState<string | null>(null);
  const activeAssetConfig = previewBikeConfig ?? bikeConfig;
  const activeCustomBarBaseId = activeAssetConfig.customHandlebarId
    ? customHandlebars.find((b) => b.id === activeAssetConfig.customHandlebarId)?.baseHandlebarId ?? null
    : null;
  const activeAssetConfigKey = [
    activeAssetConfig.category,
    activeAssetConfig.frameset,
    activeAssetConfig.devBikeId ?? '',
    activeAssetConfig.fixieFork ?? '',
    activeAssetConfig.wheelset,
    activeAssetConfig.crankset ?? '',
    activeAssetConfig.pedalStyle ?? '',
    activeAssetConfig.handlebar,
    activeAssetConfig.stem ?? '',
    activeAssetConfig.mtbFrameset,
    activeAssetConfig.mtbFork,
    activeAssetConfig.mtbWheelset,
    activeAssetConfig.mtbCrankset ?? '',
    activeAssetConfig.mtbHandlebar,
    activeAssetConfig.rider?.characterVariant ?? '',
    activeCustomBarBaseId ?? '',
    JSON.stringify(activeAssetConfig.customPartIds ?? {}),
    JSON.stringify(activeAssetConfig.extraCustomParts ?? []),
    String(devProfilesRev),
  ].join('|');
  const [bikeAssetSnapshot, setBikeAssetSnapshot] = useState<BikeAssetLoadingSnapshot>(() =>
    getLiveBikeAssetLoadingSnapshot(activeAssetConfig, activeCustomBarBaseId)
  );
  const [engineReady, setEngineReady] = useState(false);
  const [startupMinElapsed, setStartupMinElapsed] = useState(() => isAutostartRef.current);
  const [startupReady, setStartupReady] = useState(() => isAutostartRef.current);
  const [devNoticeDismissed, setDevNoticeDismissed] = useState(
    () => isAutostartRef.current || hasAcknowledgedDevNotice()
  );
  const [joinSyncPhase, setJoinSyncPhase] = useState<JoinAssetSyncPhase>(() =>
    isAutostartRef.current ? 'ready' : 'pending'
  );
  const [joinSyncMode, setJoinSyncMode] = useState<'join' | 'return'>('join');
  const [joinCloudSyncState, setJoinCloudSyncState] = useState<JoinCloudSyncState>('idle');
  const [joinCloudSyncLabel, setJoinCloudSyncLabel] = useState<string>('');
  const [joinGateDismissed, setJoinGateDismissed] = useState(() => isAutostartRef.current);
  const [joinSyncError, setJoinSyncError] = useState<string | null>(null);
  const [joinCacheStats, setJoinCacheStats] = useState<LocalAssetCacheStats | null>(null);
  const joinRunSeqRef = useRef(0);
  const phaseRef = useRef<GamePhase>('title');
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const [characterSwitchLoading, setCharacterSwitchLoading] = useState<{
    variantId: CharacterVariantId;
    startedAtMs: number;
    minElapsed: boolean;
    progress01: number;
  } | null>(null);

  const authTokenRef = useRef<string | null>(initialHydratedAccount?.token ?? null);
  const [currentAccount, setCurrentAccount] = useState<PlayerAccountPublic | null>(
    () => initialHydratedAccount?.account ?? null
  );
  const currentAccountRef = useRef<PlayerAccountPublic | null>(
    initialHydratedAccount?.account ?? null
  );
  const [betaStatus, setBetaStatus] = useState<BetaStatusSnapshot>({
    totalAccounts: 0,
    maxAccounts: 0,
    spotsRemaining: 0,
    betaFull: false,
  });
  const [dsLeaderboard, setDsLeaderboard] = useState<DsLeaderboardEntry[]>([]);
  const [lastUsername, setLastUsername] = useState<string>(() => {
    if (initialHydratedAccount?.account.username) return initialHydratedAccount.account.username;
    try {
      return window.localStorage.getItem(STORAGE_LAST_USERNAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const accountHydratedRef = useRef(Boolean(initialHydratedAccount));
  const [authNoticeBanner, setAuthNoticeBanner] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const [isMobileDevice, setIsMobileDevice] = useState(() => isMobileOrTouchDevice());
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [userQuitToPortrait, setUserQuitToPortrait] = useState(false);
  const wasPortraitRef = useRef(false);

  const [activePlayers, setActivePlayers] = useState(1);
  const [waitingInQueue, setWaitingInQueue] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [dragQueueOpen, setDragQueueOpen] = useState(false);
  const [dragQueueElapsedSec, setDragQueueElapsedSec] = useState(0);
  const dragQueueStartMsRef = useRef(0);
  const [mpRooms, setMpRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [activeMpRoom, setActiveMpRoom] = useState<MultiplayerRoomSummary | null>(null);
  const activeMpRoomRef = useRef<MultiplayerRoomSummary | null>(null);
  activeMpRoomRef.current = activeMpRoom;
  const [mpChatMessages, setMpChatMessages] = useState<MultiplayerChatMessage[]>([]);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);

  const [devStudioState, setDevStudioState] = useState<DevStudioState | null>(null);
  const devStudioStateRef = useRef<DevStudioState | null>(null);
  devStudioStateRef.current = devStudioState;
  const [devSecondCode, setDevSecondCode] = useState('');
  const [maintenanceState, setMaintenanceState] = useState<MaintenanceHoldState>(() =>
    createDefaultMaintenanceState()
  );
  const lastSeenMeshEpochRef = useRef<number>(
    (() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_MESH_RESET_EPOCH_KEY);
        const parsed = raw ? Number(raw) : 0;
        return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
      } catch {
        return 0;
      }
    })()
  );

  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const cloudUserRef = useRef<CloudUser | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error' | 'quota'
  >('idle');
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null);
  const [cloudRestoreBusy, setCloudRestoreBusy] = useState(false);
  const [cloudHydratedUid, setCloudHydratedUid] = useState<string | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const cloudPlayerSaveTimerRef = useRef<number | null>(null);
  const cloudSessionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const cloudStudioSyncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastReconciledDevCloudRef = useRef<string | null>(null);
  const localMutationIsoRef = useRef<string>(
    (() => {
      try {
        return window.localStorage.getItem(STORAGE_LOCAL_MUTATION_KEY) || '';
      } catch {
        return '';
      }
    })()
  );
  const [cloudSaveVersion, setCloudSaveVersion] = useState(0);
  const flushCloudPlayerSaveRef = useRef<(force?: boolean) => void>(() => {});
  const syncAccountProgressToServerRef = useRef<
    ((prog: PlayerProgression, score: number) => Promise<void>) | null
  >(null);
  const buildLocalCloudSavePayloadRef = useRef<
    (() => PlayerCloudSavePayload) | null
  >(null);
  const syncCloudSessionRef = useRef<
    ((user: CloudUser, options?: { isCancelled?: () => boolean; forcePush?: boolean }) => Promise<void>) | null
  >(null);
  const markLocalPlayerMutation = useCallback((bumpSave = true) => {
    const nowIso = new Date().toISOString();
    localMutationIsoRef.current = nowIso;
    try {
      window.localStorage.setItem(STORAGE_LOCAL_MUTATION_KEY, nowIso);
    } catch {
      // ignore
    }
    if (bumpSave) {
      setCloudSaveVersion((n) => n + 1);
    }
  }, []);

  const [devUpdateOverlay, setDevUpdateOverlay] = useState<{
    untilMs: number;
    totalDurationMs: number;
  } | null>(null);
  const devUpdateTimerRef = useRef<number | null>(null);

  const [telemetry, setTelemetry] = useState<HudTelemetry>(() => ({
    speedKmh: Math.round(59.4 * SPEED_CALIBRATION_RATIO),
    cadenceRpm: 118,
    gradePercent: 9,
    distanceMeters: 0,
    score: 0,
    nearMisses: 0,
    comboMultiplier: 1,
    isSkidding: false,
    skidType: 'none',
    isSprinting: false,
    isPedaling: false,
    fps: 60,
    bikeCategory: bikeConfig.category,
    gearIndex: 5,
    targetGearIndex: 5,
    cassetteTeeth: getMtbCogTeeth(4),
    targetCassetteTeeth: getMtbCogTeeth(4),
    chainringTeeth: bikeConfig.category === 'mtb' ? bikeConfig.mtbChainringTeeth : 49,
    isBraking: false,
    isCoasting: false,
    stamina: 100,
    staminaCooldown: false,
    staminaRecoverySec: 0,
    staminaMaxCooldownSec: 20,
    draftingActive: false,
    draftingVehicleLabel: '',
    draftingBonusPct: 0,
    philippinesZone: '6-Lane Highway',
    critLap: 1,
  }));

  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    const preventFileDropRefresh = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('dragover', preventFileDropRefresh);
    window.addEventListener('drop', preventFileDropRefresh);
    return () => {
      window.removeEventListener('dragover', preventFileDropRefresh);
      window.removeEventListener('drop', preventFileDropRefresh);
    };
  }, []);

  useEffect(() => {
    const syncFs = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      setIsMobileDevice(isMobileOrTouchDevice());
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const orientation = typeof screen !== 'undefined' ? screen.orientation : undefined;
    orientation?.addEventListener?.('change', syncViewport);
    const landscapeQuery = window.matchMedia?.('(orientation: landscape)');
    landscapeQuery?.addEventListener?.('change', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      orientation?.removeEventListener?.('change', syncViewport);
      landscapeQuery?.removeEventListener?.('change', syncViewport);
    };
  }, []);

  const showPortraitOverlay = shouldShowPortraitRotateOverlay({
    isMobile: isMobileDevice,
    width: viewportSize.width,
    height: viewportSize.height,
  });

  useEffect(() => {
    if (wasPortraitRef.current && !showPortraitOverlay) {
      setUserQuitToPortrait(false);
    }
    wasPortraitRef.current = showPortraitOverlay;
  }, [showPortraitOverlay]);

  useEffect(() => {
    engineRef.current?.setOrientationPaused(showPortraitOverlay);
  }, [showPortraitOverlay]);

  const requiresAccountGate = startupReady && !currentAccount && !isAutostartRef.current;
  const requiresJoinDownloadGate =
    startupReady && !requiresAccountGate && !isAutostartRef.current && !joinGateDismissed;

  useEffect(() => {
    const modalPausesMainWebgl =
      !startupReady ||
      requiresAccountGate ||
      requiresJoinDownloadGate ||
      menuModal === 'dev-studio' ||
      menuModal === 'framebuilder' ||
      menuModal === 'handlebarbuilder';
    engineRef.current?.setRenderingPaused(modalPausesMainWebgl);
  }, [startupReady, requiresAccountGate, requiresJoinDownloadGate, menuModal]);

  useEffect(() => {
    if (
      !shouldAutoEnterFullscreen({
        isMobile: isMobileDevice,
        width: viewportSize.width,
        height: viewportSize.height,
        mobileFullscreenEnabled: settings.mobileFullscreenLandscape,
        userQuitToPortrait,
        isFullscreen,
      })
    ) {
      return;
    }
    const target = document.documentElement;
    setDesiredFullscreen(true, target);
    let lastAttemptMs = 0;
    const triggerAutoFullscreen = () => {
      if (isFullscreenActive()) {
        setIsFullscreen(true);
        return;
      }
      const now = Date.now();
      if (now - lastAttemptMs < 800) return;
      lastAttemptMs = now;
      enterFullscreenLandscape(target).then((res) => {
        if (res.fullscreenActive) setIsFullscreen(true);
      });
    };
    triggerAutoFullscreen();
    const onVisibilityOrFocus = () => {
      if (!document.hidden) triggerAutoFullscreen();
    };
    window.addEventListener('pointerup', triggerAutoFullscreen, {
      passive: true,
      capture: true,
    });
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('pointerup', triggerAutoFullscreen, true);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [
    isMobileDevice,
    viewportSize.width,
    viewportSize.height,
    settings.mobileFullscreenLandscape,
    userQuitToPortrait,
    isFullscreen,
  ]);

  useEffect(() => {
    if (startupMinElapsed) return;
    const id = window.setTimeout(() => setStartupMinElapsed(true), 550);
    return () => window.clearTimeout(id);
  }, [startupMinElapsed]);

  useEffect(() => {
    if (!startupReady && engineReady && bikeAssetSnapshot.ready && startupMinElapsed) {
      setStartupReady(true);
    }
  }, [startupReady, engineReady, bikeAssetSnapshot.ready, startupMinElapsed]);

  const appliedStockOverrideAtRef = useRef<Record<string, string>>({});
  const lastAppliedActiveDevSigRef = useRef('');
  const skipNextProgSyncRef = useRef(false);
  const skipNextBikeSyncRef = useRef(false);
  const forceAccountSignOutRef = useRef<
    ((noticeMsg: string | null, clearAutoLogin?: boolean) => void) | null
  >(null);
  const refreshActiveAccountFromServerRef = useRef<(() => Promise<void>) | null>(null);

  const syncPublicDevState = useCallback((nextPublic: DevPublicState) => {
    const isDevUser = isDeveloperAccount(currentAccountRef.current);
    const stockOverrides = nextPublic.stockBikeOverrides ?? {};
    devPublicStateRef.current = {
      ...nextPublic,
      stockBikeOverrides: stockOverrides,
      customWheelsets: nextPublic.customWheelsets ?? [],
      customParts: nextPublic.customParts ?? [],
    };
    setDevPublicState(devPublicStateRef.current);
    registerAutoRigCharacters(nextPublic.autoRigCharacters ?? []);
    setRegisteredDevBikeProfiles({
      customBikes: nextPublic.customBikes,
      stockBikeOverrides: stockOverrides,
      customWheelsets: nextPublic.customWheelsets ?? [],
      customParts: nextPublic.customParts ?? [],
    });
    setDevProfilesRev((r) => r + 1);
    engineRef.current?.setDevMapHdris(nextPublic.mapHdris ?? {});
    engineRef.current?.setDevSprintConfig(
      nextPublic.sprintConfig,
      nextPublic.mtbSprintConfig,
      nextPublic.sprintConfigs ?? {}
    );
    engineRef.current?.setDevCharacterConfig(
      nextPublic.characterConfig,
      nextPublic.characterConfigs ?? {}
    );
    engineRef.current?.setDevCameraConfig(nextPublic.cameraConfig);
    engineRef.current?.setDevBikeTunes(nextPublic.bikeTunes ?? {});
    engineRef.current?.setDevMapStudioData(
      nextPublic.mapStudioScenes,
      nextPublic.mapStudioMeshes,
      nextPublic.mapStudioTextures
    );

    const activeCfg = bikeConfigRef.current;
    let candidateBike = activeCfg;
    if (activeCfg.devBikeId) {
      if (!nextPublic.customBikes.some((b) => b.id === activeCfg.devBikeId)) {
        candidateBike = {
          ...activeCfg,
          devBikeId: null,
        };
      }
    }
    if (!candidateBike.devBikeId) {
      const stockKey =
        candidateBike.category === 'mtb'
          ? candidateBike.mtbFrameset
          : candidateBike.frameset !== 'custom'
          ? candidateBike.frameset
          : null;
      const stockOverride = stockKey ? stockOverrides[stockKey] : undefined;
      if (stockKey && stockOverride) {
        if (appliedStockOverrideAtRef.current[stockKey] !== stockOverride.updatedAt) {
          appliedStockOverrideAtRef.current[stockKey] = stockOverride.updatedAt;
          candidateBike = applyDevBikeToBikeConfig(candidateBike, stockOverride, {
            preserveColor: candidateBike.frameset === 'tsunami-snm100',
          });
        }
      }
    }

    const sanitizedActive = sanitizeConfigWithPublicState(
      candidateBike,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    const sanitizedCats = {
      fixie: sanitizeConfigWithPublicState(
        categoryBuildsRef.current.fixie,
        progressionRef.current,
        currentAccountRef.current,
        devPublicStateRef.current
      ),
      mtb: sanitizeConfigWithPublicState(
        categoryBuildsRef.current.mtb,
        progressionRef.current,
        currentAccountRef.current,
        devPublicStateRef.current
      ),
    };
    categoryBuildsRef.current = {
      ...sanitizedCats,
      [sanitizedActive.category]: cloneBikeConfig(sanitizedActive),
    };

    const activeDevBikeSpec = sanitizedActive.devBikeId
      ? nextPublic.customBikes.find((b) => b.id === sanitizedActive.devBikeId)
      : stockOverrides[
          sanitizedActive.category === 'mtb'
            ? sanitizedActive.mtbFrameset
            : sanitizedActive.frameset
        ];
    const activeWheelKey =
      sanitizedActive.category === 'mtb' ? sanitizedActive.mtbWheelset : sanitizedActive.wheelset;
    const activeCustomWs =
      typeof activeWheelKey === 'string' && activeWheelKey.startsWith('custom:')
        ? (nextPublic.customWheelsets ?? []).find((w) => w.id === activeWheelKey.slice(7))
        : undefined;
    const rawPartTokens: string[] = [
      sanitizedActive.fixieFork,
      sanitizedActive.mtbFork,
      sanitizedActive.crankset,
      sanitizedActive.mtbCrankset,
      sanitizedActive.handlebar,
      sanitizedActive.mtbHandlebar,
      sanitizedActive.stem,
      sanitizedActive.pedalStyle,
    ].filter((v): v is NonNullable<typeof v> => typeof v === 'string' && v.startsWith('custom:'));
    const extraTokens: string[] = [
      ...Object.values(sanitizedActive.customPartIds ?? {}),
      ...(sanitizedActive.extraCustomParts ?? []),
    ]
      .filter((v): v is string => typeof v === 'string' && Boolean(v))
      .map((v) => (v.startsWith('custom:') ? v : `custom:${v}`));
    const activePartSig = [...rawPartTokens, ...extraTokens]
      .map((tok) => {
        const cp = (nextPublic.customParts ?? []).find((p) => p.id === tok.slice(7));
        return cp ? `${cp.id}:${cp.updatedAt}` : tok;
      })
      .join(',');
    const activeDevSig = `${activeDevBikeSpec?.id ?? ''}:${activeDevBikeSpec?.updatedAt ?? ''}|${activeCustomWs?.id ?? ''}:${activeCustomWs?.updatedAt ?? ''}|${activePartSig}`;

    const changedActive = !areBikeConfigsEqual(sanitizedActive, activeCfg);
    if (changedActive) {
      const cloned = cloneBikeConfig(sanitizedActive);
      bikeConfigRef.current = cloned;
      setBikeConfig(cloned);
      lastAppliedActiveDevSigRef.current = activeDevSig;
      engineRef.current?.updateBikeConfig(cloned);
    } else if (activeDevSig !== '||' && lastAppliedActiveDevSigRef.current !== activeDevSig) {
      lastAppliedActiveDevSigRef.current = activeDevSig;
      engineRef.current?.updateBikeConfig(activeCfg);
    } else {
      lastAppliedActiveDevSigRef.current = activeDevSig;
    }

    try {
      if (changedActive) {
        window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(sanitizedActive));
      }
      window.localStorage.setItem(
        STORAGE_CATEGORY_BUILDS_KEY,
        JSON.stringify(categoryBuildsRef.current)
      );
    } catch {
      // ignore storage errors
    }

    const activeMapId = settingsRef.current.mapId;
    if (
      !isCatalogItemAvailableForUser(
        nextPublic.availability,
        `feature:map-${activeMapId}`,
        isDevUser,
        true
      )
    ) {
      const fallbackMap = MAPS.find((m) =>
        isCatalogItemAvailableForUser(nextPublic.availability, `feature:map-${m.id}`, isDevUser, true)
      );
      if (fallbackMap && fallbackMap.id !== activeMapId) {
        const nextSettings: GameSettings = {
          ...settingsRef.current,
          mapId: fallbackMap.id,
        };
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        engineRef.current?.updateSettings(nextSettings);
        try {
          window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(nextSettings));
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const filterResolvableCloudAssets = useCallback(
    (cloudPub: DevPublicState, serverPub: DevPublicState | null): DevPublicState => {
      const serverUrls = new Set<string>();
      const collectServerUrls = (pub: DevPublicState | null) => {
        if (!pub) return;
        for (const b of pub.customBikes ?? []) {
          for (const p of b.importedParts ?? []) {
            if (p.payloadUrl) serverUrls.add(p.payloadUrl);
          }
        }
        for (const b of Object.values(pub.stockBikeOverrides ?? {})) {
          for (const p of b.importedParts ?? []) {
            if (p.payloadUrl) serverUrls.add(p.payloadUrl);
          }
        }
        for (const w of pub.customWheelsets ?? []) {
          if (w.frontWheelPart?.payloadUrl) serverUrls.add(w.frontWheelPart.payloadUrl);
          if (w.rearWheelPart?.payloadUrl) serverUrls.add(w.rearWheelPart.payloadUrl);
        }
        for (const cp of pub.customParts ?? []) {
          if (cp.part?.payloadUrl) serverUrls.add(cp.part.payloadUrl);
        }
      };
      collectServerUrls(serverPub);

      const isResolvablePart = (
        part: { payloadData?: string; payloadUrl?: string } | null | undefined
      ): boolean => {
        if (!part) return false;
        if (typeof part.payloadData === 'string' && part.payloadData.length > 0) return true;
        if (typeof part.payloadUrl === 'string' && part.payloadUrl.length > 0) {
          if (!part.payloadUrl.startsWith('/api/dev/assets/')) return true;
          return serverUrls.has(part.payloadUrl);
        }
        return false;
      };

      return {
        ...cloudPub,
        customBikes: (cloudPub.customBikes ?? []).filter(
          (b) => (b.importedParts ?? []).length === 0 || (b.importedParts ?? []).some(isResolvablePart)
        ),
        customWheelsets: (cloudPub.customWheelsets ?? []).filter(
          (w) => isResolvablePart(w.frontWheelPart) || isResolvablePart(w.rearWheelPart)
        ),
        customParts: (cloudPub.customParts ?? []).filter((cp) => isResolvablePart(cp.part)),
      };
    },
    []
  );

  const refreshDevPublicState = useCallback(
    async (
      options: { forceRefresh?: boolean; bypassCooldown?: boolean } = {}
    ): Promise<{
      publicState: DevPublicState | null;
      blobResult: LocalAssetBlobSyncResult;
    }> => {
      const viewerIsDev = isDeveloperAccount(currentAccountRef.current);
      const token = authTokenRef.current;
      let cachedPublicState: DevPublicState | null = null;

      // 1. Instant offline-first hydrate from phone/browser IndexedDB (0 network reads!)
      if (!options.forceRefresh) {
        try {
          const cachedLocal = await hydrateDevStudioFromLocalCache(viewerIsDev);
          if (cachedLocal) {
            cachedPublicState = filterResolvableCloudAssets(cachedLocal.publicState, null);
            syncPublicDevState(cachedPublicState);
          }
        } catch {
          // ignore local cache read errors
        }
      }

      const fetchServer = async (): Promise<DevPublicState | null> => {
        try {
          const res = await fetch('/api/dev/public-state', {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          });
          if (!res.ok) return null;
          const data = await res.json();
          return data?.publicState ?? (data?.availability ? data : null);
        } catch {
          return null;
        }
      };
      const fetchCloud = async () => {
        try {
          return await loadPublicDevStudioFromFirestore(viewerIsDev, {
            forceRefresh: options.forceRefresh,
            bypassCooldown: options.bypassCooldown,
            deferCompleteEmit: true,
          });
        } catch {
          return null;
        }
      };
      const [serverPub, cloudRes] = await Promise.all([fetchServer(), fetchCloud()]);
      let resolvedPublicState: DevPublicState | null = null;
      if (cloudRes) {
        const safeCloud = filterResolvableCloudAssets(cloudRes.publicState, serverPub);
        if (serverPub) {
          const serverTs = Date.parse(serverPub.updatedAt || '') || 0;
          const cloudTs = Date.parse(cloudRes.clientUpdatedAt || '') || 0;
          const cloudHasUsableAssets =
            safeCloud.customBikes.length > 0 ||
            (safeCloud.customWheelsets?.length ?? 0) > 0 ||
            (safeCloud.customParts?.length ?? 0) > 0 ||
            Object.keys(safeCloud.stockBikeOverrides ?? {}).length > 0 ||
            Object.keys(safeCloud.mapHdris ?? {}).length > 0 ||
            (safeCloud.customArtworks?.length ?? 0) > 0;
          if (cloudTs > serverTs + 1000 || cloudHasUsableAssets) {
            resolvedPublicState = safeCloud;
          } else {
            resolvedPublicState = serverPub;
          }
        } else {
          resolvedPublicState = safeCloud;
        }
      } else if (serverPub) {
        resolvedPublicState = serverPub;
      }

      if (resolvedPublicState) {
        syncPublicDevState(resolvedPublicState);
      }

      const targetPublicState = resolvedPublicState ?? cachedPublicState ?? devPublicStateRef.current;
      const blobResult = await cacheAllUploadedAssetsToLocal(targetPublicState, {
        forceRefresh: options.forceRefresh,
        catalogItemCount: targetPublicState?.catalogItems?.length ?? 0,
      });

      return {
        publicState: targetPublicState,
        blobResult,
      };
    },
    [filterResolvableCloudAssets, syncPublicDevState]
  );

  const runJoinAssetDownload = useCallback(
    async (mode: 'join' | 'return' = 'join') => {
      if (isAutostartRef.current) {
        setJoinSyncPhase('ready');
        setJoinGateDismissed(true);
        return;
      }
      const seq = ++joinRunSeqRef.current;
      setJoinSyncMode(mode);
      setJoinGateDismissed(false);
      setJoinSyncPhase('syncing');
      setJoinSyncError(null);
      setJoinCloudSyncState('syncing');
      setJoinCloudSyncLabel(
        mode === 'return'
          ? 'Saving progress & verifying cloud sync…'
          : 'Auto-syncing saved progress with cloud…'
      );

      // Run cloud save auto-sync safely in parallel (never blocks offline users permanently)
      const cloudSyncTask = (async (): Promise<{ state: JoinCloudSyncState; label: string }> => {
        try {
          if (currentAccountRef.current && authTokenRef.current) {
            await Promise.race([
              syncAccountProgressToServerRef.current?.(progressionRef.current, bestScoreRef.current) ??
                Promise.resolve(),
              new Promise<void>((resolve) => window.setTimeout(resolve, 4500)),
            ]);
          }
          const activeCloudUser = cloudUserRef.current;
          if (activeCloudUser) {
            const payloadSnapshot = buildLocalCloudSavePayloadRef.current?.();
            if (payloadSnapshot) {
              // Queue a durable local backup before attempting cloud sync so nothing can be lost
              savePendingPlayerCloudSave(
                activeCloudUser.uid,
                payloadSnapshot,
                mode === 'return' ? 'map-exit' : 'join-sync'
              );
            }
            if (cloudHydratedUidRef.current === activeCloudUser.uid && payloadSnapshot) {
              await Promise.race([
                savePlayerSaveToFirestore(activeCloudUser, payloadSnapshot, {
                  force: false,
                }),
                new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 5500)),
              ]);
            } else {
              await Promise.race([
                syncCloudSessionRef.current?.(activeCloudUser, { forcePush: false }) ??
                  Promise.resolve(),
                new Promise<void>((resolve) => window.setTimeout(resolve, 6500)),
              ]);
            }
            return {
              state: 'synced',
              label: `Cloud save synced (${activeCloudUser.email || 'Google Cloud'})`,
            };
          }
          return {
            state: 'local',
            label: currentAccountRef.current
              ? 'Saved locally — sign in to Google Cloud to sync'
              : 'Saved locally on this device',
          };
        } catch (err) {
          return {
            state: 'error',
            label: isFirestoreQuotaError(err)
              ? 'Cloud quota reached — saved locally for retry'
              : 'Cloud sync offline — saved locally for retry',
          };
        }
      })();

      try {
        let blobResult: LocalAssetBlobSyncResult;
        if (mode === 'return') {
          // IndexedDB-first verification on map exit: keeps Firestore reads near zero for 500+ players
          // while ensuring every previously downloaded mesh & bike profile stays hydrated and loaded.
          const cachedStudio = await hydrateDevStudioFromLocalCache(
            isDeveloperAccount(currentAccountRef.current)
          ).catch(() => null);
          const targetPublic = cachedStudio?.publicState ?? devPublicStateRef.current;
          if (targetPublic) {
            syncPublicDevState(targetPublic);
          }
          blobResult = await cacheAllUploadedAssetsToLocal(targetPublic, {
            forceRefresh: false,
            catalogItemCount: targetPublic?.catalogItems?.length ?? 0,
          });
          await ensureBikeAssetsLoaded(activeAssetConfig, activeCustomBarBaseId).catch(() => {});
        } else {
          const refreshed = await refreshDevPublicState({ bypassCooldown: true });
          blobResult = refreshed.blobResult;
          await ensureBikeAssetsLoaded(activeAssetConfig, activeCustomBarBaseId).catch(() => {});
        }

        const [stats, cloudOutcome] = await Promise.all([
          getLocalAssetCacheStats().catch(() => null),
          cloudSyncTask,
        ]);
        if (seq !== joinRunSeqRef.current) return;
        if (stats) setJoinCacheStats(stats);
        setJoinCloudSyncState(cloudOutcome.state);
        setJoinCloudSyncLabel(cloudOutcome.label);

        if (
          mode === 'join' &&
          blobResult.hadNetworkError &&
          blobResult.downloadedAssets === 0 &&
          blobResult.skippedCachedAssets === 0
        ) {
          setJoinSyncError(
            blobResult.lastError || 'Could not download uploaded meshes. Check your connection.'
          );
          setJoinSyncPhase('error');
          return;
        }
        setJoinSyncPhase('ready');
      } catch (err) {
        if (seq !== joinRunSeqRef.current) return;
        const [stats, cloudOutcome] = await Promise.all([
          getLocalAssetCacheStats().catch(() => null),
          cloudSyncTask,
        ]);
        if (stats) setJoinCacheStats(stats);
        setJoinCloudSyncState(cloudOutcome.state);
        setJoinCloudSyncLabel(cloudOutcome.label);
        if (mode === 'return') {
          // On map exit, never trap the player on an error screen if local cache was already loaded
          setJoinSyncPhase('ready');
          return;
        }
        setJoinSyncError(
          err instanceof Error ? err.message : 'Failed to sync uploaded game meshes & assets.'
        );
        setJoinSyncPhase('error');
      }
    },
    [
      activeAssetConfig,
      activeCustomBarBaseId,
      refreshDevPublicState,
      syncPublicDevState,
    ]
  );

  useEffect(() => {
    if (isAutostartRef.current) return;
    if (!startupReady) return;
    if (!currentAccount) return;
    if (joinSyncPhase !== 'pending') return;
    void runJoinAssetDownload('join');
  }, [startupReady, currentAccount, joinSyncPhase, runJoinAssetDownload]);

  useEffect(() => {
    if (!requiresJoinDownloadGate) return;
    void getLocalAssetCacheStats()
      .then((stats) => setJoinCacheStats(stats))
      .catch(() => {});
  }, [requiresJoinDownloadGate, localSyncProgress?.completedItems]);

  useEffect(() => {
    if (!requiresJoinDownloadGate || joinSyncPhase !== 'ready') return;
    const delayMs = joinSyncMode === 'return' ? 750 : 1100;
    const timer = window.setTimeout(() => {
      setJoinGateDismissed(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [requiresJoinDownloadGate, joinSyncPhase, joinSyncMode]);

  const handleClearLocalAssetCache = useCallback(async () => {
    await clearLocalAssetCache();
    clearMissingAssetUrlCache();
  }, []);

  const handleRedownloadCloudAssets = useCallback(async () => {
    await clearLocalAssetCache();
    clearMissingAssetUrlCache();
    await refreshDevPublicState({ forceRefresh: true });
  }, [refreshDevPublicState]);

  const refreshBetaAndLeaderboard = useCallback(async () => {
    try {
      const res = await fetch('/api/leaderboard/ds');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.betaStatus) setBetaStatus(data.betaStatus);
      if (Array.isArray(data?.entries)) setDsLeaderboard(data.entries);
    } catch {
      // ignore
    }
  }, []);

  const applyIncomingMaintenanceState = useCallback(
    async (raw: unknown) => {
      const next = normalizeMaintenanceState(raw);
      setMaintenanceState(next);
      if (shouldWipeLocalMeshesForEpoch(next, lastSeenMeshEpochRef.current)) {
        lastSeenMeshEpochRef.current = next.meshResetEpoch;
        try {
          window.localStorage.setItem(STORAGE_MESH_RESET_EPOCH_KEY, String(next.meshResetEpoch));
        } catch {
          // ignore
        }
        await clearLocalAssetCache();
        clearMissingAssetUrlCache();
        await refreshDevPublicState();
      }
    },
    [refreshDevPublicState]
  );

  const applyIncomingMaintenanceStateRef = useRef(applyIncomingMaintenanceState);
  applyIncomingMaintenanceStateRef.current = applyIncomingMaintenanceState;

  useEffect(() => {
    refreshBetaAndLeaderboard();
    if (!currentAccountRef.current || isAutostartRef.current) {
      void refreshDevPublicState();
    }
    void (async () => {
      try {
        const res = await fetch('/api/maintenance/status');
        if (!res.ok) return;
        const data = await res.json();
        if (data?.maintenanceState) {
          await applyIncomingMaintenanceStateRef.current(data.maintenanceState);
        }
      } catch {
        // ignore offline startup error
      }
    })();
  }, [refreshBetaAndLeaderboard, refreshDevPublicState]);

  useEffect(() => {
    const suppressContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener('contextmenu', suppressContextMenu);
    return () => {
      window.removeEventListener('contextmenu', suppressContextMenu);
    };
  }, []);

  useEffect(() => {
    registerAutoRigCharacters(devPublicState.autoRigCharacters ?? []);
  }, [devPublicState.autoRigCharacters]);

  useEffect(() => {
    const typo = normalizeDevTypographyConfig(devPublicState.typography);
    const root = document.documentElement;
    root.style.setProperty(
      '--font-display',
      `'${typo.displayFont}', 'Space Grotesk', system-ui, sans-serif`
    );
    root.style.setProperty(
      '--font-body',
      `'${typo.bodyFont}', 'Inter', system-ui, sans-serif`
    );
    root.style.setProperty(
      '--font-mono',
      `'${typo.monoFont}', 'JetBrains Mono', ui-monospace, monospace`
    );
    root.style.setProperty('--heading-weight', String(typo.headingWeight));
    root.style.setProperty('--heading-tracking', `${typo.headingTrackingEm}em`);
    root.style.setProperty('--ui-scale', String((typo.uiScalePct || 100) / 100));

    const families = Array.from(
      new Set([typo.displayFont, typo.bodyFont, typo.monoFont].map((f) => f.trim()).filter(Boolean))
    );
    const gfHref = `https://fonts.googleapis.com/css2?${families
      .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700;800;900`)
      .join('&')}&display=swap`;
    let gfLink = document.getElementById('dev-google-fonts-link') as HTMLLinkElement | null;
    if (!gfLink) {
      gfLink = document.createElement('link');
      gfLink.id = 'dev-google-fonts-link';
      gfLink.rel = 'stylesheet';
      document.head.appendChild(gfLink);
    }
    if (gfLink.href !== gfHref) {
      gfLink.href = gfHref;
    }

    const customUrl = (typo.customFontCssUrl ?? '').trim();
    const safeCustomUrl =
      customUrl.startsWith('https://') || customUrl.startsWith('/') ? customUrl : '';
    let customLink = document.getElementById('dev-custom-font-css-link') as HTMLLinkElement | null;
    if (safeCustomUrl) {
      if (!customLink) {
        customLink = document.createElement('link');
        customLink.id = 'dev-custom-font-css-link';
        customLink.rel = 'stylesheet';
        document.head.appendChild(customLink);
      }
      if (customLink.href !== safeCustomUrl) {
        customLink.href = safeCustomUrl;
      }
    } else if (customLink) {
      customLink.remove();
    }
  }, [devPublicState.typography]);

  const syncAccountProgressToServer = useCallback(
    async (nextProg: PlayerProgression, nextBestScore: number) => {
      const token = authTokenRef.current;
      const acct = currentAccountRef.current;
      if (!acct) return;
      const bodyPayload = {
        progression: nextProg,
        bestScore: nextBestScore,
        bikeConfig: bikeConfigRef.current,
        categoryBuilds: categoryBuildsRef.current,
      };
      saveActiveDeviceSession({
        token: token || '',
        account: {
          ...acct,
          bestScore: Math.max(acct.bestScore, nextBestScore),
          progression: nextProg,
          bikeConfig: bikeConfigRef.current,
          categoryBuilds: categoryBuildsRef.current,
          updatedAt: new Date().toISOString(),
        },
        rememberOnDevice: true,
      });
      if (!token) return;
      try {
        const res = await fetch('/api/account/progress', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(bodyPayload),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.account) {
            const updatedAcct = data.account as PlayerAccountPublic;
            const updatedBackup = data.accountBackup;
            currentAccountRef.current = updatedAcct;
            setCurrentAccount(updatedAcct);
            saveActiveDeviceSession({
              token,
              account: updatedAcct,
              accountBackup: updatedBackup,
              rememberOnDevice: true,
            });
          }
          return;
        }
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          if (errData?.banned) {
            forceAccountSignOutRef.current?.(
              typeof errData?.error === 'string'
                ? errData.error
                : `Account banned${errData?.bannedReason ? `: ${errData.bannedReason}` : '.'}`,
              true
            );
            return;
          }
        }
        if (res.status === 401 || res.status === 404) {
          const activeDevice = loadActiveDeviceSession();
          if (activeDevice?.accountBackup) {
            const restoreRes = await fetch('/api/auth/restore', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                accountBackup: activeDevice.accountBackup,
                localProgression: nextProg,
                localBestScore: nextBestScore,
                bikeConfig: bikeConfigRef.current,
                categoryBuilds: categoryBuildsRef.current,
              }),
            });
            if (restoreRes.status === 403) {
              const rErr = await restoreRes.json().catch(() => ({}));
              if (rErr?.banned) {
                forceAccountSignOutRef.current?.(
                  typeof rErr?.error === 'string'
                    ? rErr.error
                    : `Account banned${rErr?.bannedReason ? `: ${rErr.bannedReason}` : '.'}`,
                  true
                );
                return;
              }
            }
            if (restoreRes.ok) {
              const rData = await restoreRes.json().catch(() => ({}));
              if (rData?.account && rData?.token) {
                const nextToken = String(rData.token);
                const nextAcct = rData.account as PlayerAccountPublic;
                const nextBackup = rData.accountBackup;
                authTokenRef.current = nextToken;
                mpClientRef.current?.setAuthToken(nextToken);
                currentAccountRef.current = nextAcct;
                setCurrentAccount(nextAcct);
                saveActiveDeviceSession({
                  token: nextToken,
                  account: nextAcct,
                  accountBackup: nextBackup,
                  rememberOnDevice: true,
                });
              }
            }
          }
        }
      } catch {
        // ignore network errors
      }
    },
    []
  );

  const buildLocalCloudSavePayload = useCallback(
    (
      accountOverride?: PlayerAccountPublic | null,
      backupOverride?: ReturnType<typeof loadActiveDeviceSession> extends infer T
        ? T extends { accountBackup?: infer B }
          ? B
          : undefined
        : never
    ): PlayerCloudSavePayload => {
      const acct = accountOverride ?? currentAccountRef.current;
      const sessionBackup = backupOverride ?? loadActiveDeviceSession()?.accountBackup;
      return {
        bestScore: bestScoreRef.current,
        progression: progressionRef.current,
        bikeConfig: bikeConfigRef.current,
        categoryBuilds: categoryBuildsRef.current,
        savedBuilds: savedBuildsRef.current,
        customFrames: customFramesRef.current,
        customHandlebars: customHandlebarsRef.current,
        settings: settingsRef.current,
        linkedUsername: acct?.username ?? sessionBackup?.username ?? '',
        linkedBetaCode: acct?.betaCode ?? sessionBackup?.betaCode ?? '',
        ...(sessionBackup ? { accountBackup: sessionBackup } : {}),
        clientUpdatedAt: localMutationIsoRef.current || '1970-01-01T00:00:00.000Z',
      };
    },
    []
  );

  useEffect(() => {
    syncAccountProgressToServerRef.current = syncAccountProgressToServer;
    buildLocalCloudSavePayloadRef.current = buildLocalCloudSavePayload;
  }, [syncAccountProgressToServer, buildLocalCloudSavePayload]);

  const enqueueDevStudioCloudSync = useCallback(
    (nextStudioState: DevStudioState, force = false) => {
      const activeCloudUser = cloudUserRef.current;
      if (!activeCloudUser || !isCloudAdminUser(activeCloudUser)) return Promise.resolve();
      const nextJob = cloudStudioSyncQueueRef.current
        .catch(() => void 0)
        .then(async () => {
          setCloudSyncStatus('syncing');
          setCloudSyncMessage('Saving Developer Studio to Firestore…');
          try {
            await syncDevStudioToFirestore(activeCloudUser, nextStudioState, {
              includeAccountsBackup: true,
              force,
            });
            setCloudSyncStatus('synced');
            setCloudSyncMessage(`Cloud saved at ${new Date().toLocaleTimeString()}`);
          } catch (err) {
            if (isFirestoreQuotaError(err)) {
              setCloudSyncStatus('quota');
              setCloudSyncMessage('Firestore daily write limit reached — saved locally.');
            } else {
              setCloudSyncStatus('error');
              setCloudSyncMessage(formatCloudSyncError(err, 'Cloud sync failed — saved locally.'));
            }
          }
        });
      cloudStudioSyncQueueRef.current = nextJob;
      return nextJob;
    },
    []
  );

  const reconcileAdminDevStudioWithCloud = useCallback(
    async (user: CloudUser, token: string, forcePush = false) => {
      if (!isCloudAdminUser(user) || !token) return;
      const syncKey = `${user.uid}:${token.slice(0, 12)}`;
      if (!forcePush && lastReconciledDevCloudRef.current === syncKey) return;
      setCloudSyncStatus('syncing');
      setCloudSyncMessage('Checking Firestore Developer Studio backup…');
      try {
        const cloudBackup = await loadFullDevStudioBackupFromFirestore(user);
        const hydrateRes = await fetch('/api/dev/cloud-hydrate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...(cloudBackup?.studioState ? { studioState: cloudBackup.studioState } : {}),
            ...(cloudBackup?.accounts && cloudBackup.accounts.length > 0
              ? { accounts: cloudBackup.accounts }
              : {}),
          }),
        });
        if (!hydrateRes.ok) {
          setCloudSyncStatus('error');
          setCloudSyncMessage('Could not reconcile Developer Studio with server.');
          return;
        }
        const hData = await hydrateRes.json().catch(() => ({}));
        if (hData?.studioState && hData?.publicState) {
          const nextStudio = hData.studioState as DevStudioState;
          const nextPub = hData.publicState as DevPublicState;
          devStudioStateRef.current = nextStudio;
          setDevStudioState(nextStudio);
          syncPublicDevState(nextPub);
          if (!hData.hydrated || forcePush) {
            await enqueueDevStudioCloudSync(nextStudio, forcePush);
          } else {
            setCloudSyncStatus('synced');
            setCloudSyncMessage('Restored Developer Studio & accounts from Firestore.');
          }
        }
        if (hData?.account && currentAccountRef.current?.id === hData.account.id) {
          const updatedAcct = hData.account as PlayerAccountPublic;
          const updatedBackup = hData.accountBackup;
          currentAccountRef.current = updatedAcct;
          setCurrentAccount(updatedAcct);
          saveActiveDeviceSession({
            token,
            account: updatedAcct,
            accountBackup: updatedBackup,
            rememberOnDevice: true,
          });
        }
        lastReconciledDevCloudRef.current = syncKey;
        refreshBetaAndLeaderboard();
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          setCloudSyncStatus('quota');
          setCloudSyncMessage('Firestore quota limit reached.');
        } else {
          setCloudSyncStatus('error');
          setCloudSyncMessage(
            formatCloudSyncError(err, 'Could not sync Developer Studio with cloud.')
          );
        }
      }
    },
    [enqueueDevStudioCloudSync, refreshBetaAndLeaderboard, syncPublicDevState]
  );

  useEffect(() => {
    progressionRef.current = progression;
    engineRef.current?.updatePlayerStats(progression.stats);
    try {
      window.localStorage.setItem(STORAGE_PROGRESSION_KEY, JSON.stringify(progression));
    } catch {
      // ignore
    }
    if (skipNextProgSyncRef.current) {
      skipNextProgSyncRef.current = false;
      return;
    }
    if (accountHydratedRef.current && authTokenRef.current && currentAccountRef.current) {
      syncAccountProgressToServer(progression, bestScore);
    }
  }, [progression, bestScore, syncAccountProgressToServer]);

  useEffect(() => {
    if (skipNextBikeSyncRef.current) {
      skipNextBikeSyncRef.current = false;
      return;
    }
    if (accountHydratedRef.current && authTokenRef.current && currentAccountRef.current) {
      syncAccountProgressToServer(progressionRef.current, bestScore);
    }
  }, [bikeConfig, bestScore, syncAccountProgressToServer]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const flushCloudPlayerSave = useCallback(
    (force = false) => {
      if (cloudPlayerSaveTimerRef.current !== null) {
        window.clearTimeout(cloudPlayerSaveTimerRef.current);
        cloudPlayerSaveTimerRef.current = null;
      }
      const activeCloudUser = cloudUserRef.current;
      if (!activeCloudUser || cloudHydratedUidRef.current !== activeCloudUser.uid) return;
      savePlayerSaveToFirestore(activeCloudUser, buildLocalCloudSavePayload(), { force })
        .then(async (didWrite) => {
          if (didWrite) {
            setCloudSyncStatus('synced');
            setCloudSyncMessage(`Saved to Google Cloud (${new Date().toLocaleTimeString()})`);
          }
          if (currentAccountRef.current) {
            await syncLeaderboardEntryToFirestore(activeCloudUser, currentAccountRef.current);
          }
        })
        .catch((err) => {
          if (isFirestoreQuotaError(err)) {
            setCloudSyncStatus('quota');
            setCloudSyncMessage('Cloud quota limit reached — progress saved locally.');
          } else {
            setCloudSyncStatus('error');
            setCloudSyncMessage(formatCloudSyncError(err, 'Cloud save failed — saved locally.'));
          }
        });
    },
    [buildLocalCloudSavePayload]
  );

  useEffect(() => {
    flushCloudPlayerSaveRef.current = flushCloudPlayerSave;
  }, [flushCloudPlayerSave]);

  useEffect(() => {
    if (!cloudUser || cloudHydratedUid !== cloudUser.uid) return;
    if (cloudPlayerSaveTimerRef.current !== null) {
      window.clearTimeout(cloudPlayerSaveTimerRef.current);
    }
    cloudPlayerSaveTimerRef.current = window.setTimeout(() => {
      flushCloudPlayerSave(false);
    }, 1000);
    return () => {
      if (cloudPlayerSaveTimerRef.current !== null) {
        window.clearTimeout(cloudPlayerSaveTimerRef.current);
        cloudPlayerSaveTimerRef.current = null;
      }
    };
  }, [
    cloudUser,
    cloudHydratedUid,
    cloudSaveVersion,
    progression,
    bestScore,
    bikeConfig,
    savedBuilds,
    customFrames,
    customHandlebars,
    settings,
    flushCloudPlayerSave,
  ]);

  useEffect(() => {
    const handleBackgroundFlush = () => {
      const activeCloudUser = cloudUserRef.current;
      if (activeCloudUser) {
        // Persist a durable local snapshot before the tab closes or hides so no edits are lost
        savePendingPlayerCloudSave(activeCloudUser.uid, buildLocalCloudSavePayload(), 'pagehide');
      }
      if (cloudPlayerSaveTimerRef.current !== null) {
        flushCloudPlayerSaveRef.current(false);
      }
    };
    const handleRetryPending = () => {
      const activeCloudUser = cloudUserRef.current;
      if (!activeCloudUser) return;
      if (loadPendingPlayerCloudSave(activeCloudUser.uid)) {
        flushCloudPlayerSaveRef.current(false);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleBackgroundFlush();
      } else if (document.visibilityState === 'visible') {
        handleRetryPending();
      }
    };
    window.addEventListener('pagehide', handleBackgroundFlush);
    window.addEventListener('online', handleRetryPending);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleBackgroundFlush);
      window.removeEventListener('online', handleRetryPending);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [buildLocalCloudSavePayload]);

  useEffect(() => {
    let active = true;
    const syncSnapshot = () => {
      if (!active) return;
      setBikeAssetSnapshot(getLiveBikeAssetLoadingSnapshot(activeAssetConfig, activeCustomBarBaseId));
    };
    setBikeLoadError(null);
    syncSnapshot();
    const current = getLiveBikeAssetLoadingSnapshot(activeAssetConfig, activeCustomBarBaseId);
    let unsubscribe = () => {};
    if (!current.ready) {
      unsubscribe = subscribeBikeAssetLoading(activeAssetConfig, activeCustomBarBaseId, syncSnapshot);
      ensureBikeAssetsLoaded(activeAssetConfig, activeCustomBarBaseId)
        .then(() => {
          syncSnapshot();
        })
        .catch((err) => {
          if (!active) return;
          setBikeLoadError(err instanceof Error ? err.message : String(err));
        });
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeAssetConfigKey, bikeLoadRetryNonce]);

  useEffect(() => {
    if (!characterSwitchLoading) return;
    const variantId = characterSwitchLoading.variantId;
    const startedAtMs = characterSwitchLoading.startedAtMs;
    let active = true;

    const cachedNow = Boolean(getCachedJayJoGlb(variantId));
    const minDurationMs = cachedNow ? 420 : 320;
    let minDone = characterSwitchLoading.minElapsed;
    let mounted = cachedNow;
    let rafId = 0;

    const updateProgress = () => {
      if (!active) return;
      const prog = getJayJoGlbLoadProgress(variantId);
      mounted = prog.loaded;
      const elapsed01 = Math.min(1, (Date.now() - startedAtMs) / minDurationMs);
      const combined01 = prog.loaded
        ? 0.35 + 0.65 * elapsed01
        : Math.max(0.06, prog.progress01 * 0.92);

      if (mounted && minDone) {
        setCharacterSwitchLoading(null);
        return;
      }

      setCharacterSwitchLoading((prev) => {
        if (!prev || prev.variantId !== variantId || prev.startedAtMs !== startedAtMs) return prev;
        return {
          ...prev,
          minElapsed: minDone,
          progress01: Math.max(prev.progress01, Math.min(0.99, combined01)),
        };
      });
    };

    if (!cachedNow) {
      loadJayJoGlb(variantId)
        .then(() => {
          if (!active) return;
          mounted = true;
          rafId = window.requestAnimationFrame(() => {
            updateProgress();
          });
        })
        .catch((err) => {
          if (!active) return;
          setBikeLoadError(err instanceof Error ? err.message : String(err));
        });
    }

    const unsubReady = onJayJoGlbReady(
      () => {
        mounted = true;
        updateProgress();
      },
      false,
      variantId
    );
    const unsubProg = onJayJoGlbProgress(updateProgress, variantId);
    const tickId = window.setInterval(updateProgress, 45);
    const minTimer = window.setTimeout(() => {
      minDone = true;
      updateProgress();
    }, minDurationMs);

    return () => {
      active = false;
      unsubReady();
      unsubProg();
      window.clearInterval(tickId);
      window.clearTimeout(minTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [characterSwitchLoading?.variantId, characterSwitchLoading?.startedAtMs]);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;
    let engine: FixedGearEngine;
    try {
      engine = new FixedGearEngine(
        mountEl,
        bikeConfig,
        settings,
        bestScore,
        {
          onHudUpdate: (nextHud) => setTelemetry(nextHud),
          onFpsUpdate: (fps) => {
            lastDevFpsRef.current = fps;
            if (devFpsRef.current) devFpsRef.current.textContent = `${fps} FPS`;
          },
          onMtbGearChange: (engaged, target) => {
            setActiveCogIndex(engaged);
            setTargetCogIndex(target);
          },
          onDragStateSync: (payload) => {
            mpClientRef.current?.sendDragSprintState(payload);
          },
          onDragFalseStart: () => {
            mpClientRef.current?.sendDragSprintFalseStart();
          },
          onDragFinish: (timeSec) => {
            mpClientRef.current?.sendDragSprintFinish(timeSec);
          },
          onMultiplayerStateSync: (tx) => {
            if (!activeMpRoomRef.current) return;
            mpClientRef.current?.sendMultiplayerState(tx);
          },
          onReplayRecordProgress: (recState, elapsedSec, maxDurationSec) => {
            setReplayRecordState(recState);
            setReplayRecordElapsedSec(elapsedSec);
            setReplayRecordMaxSec(maxDurationSec);
          },
          onReplayClipRecorded: (clip) => {
            setRecordedClip(clip);
            setReplayFinishNotice({
              id: clip.id,
              durationSec: clip.durationSec,
            });
            if (replayNoticeTimerRef.current !== null) {
              window.clearTimeout(replayNoticeTimerRef.current);
            }
            replayNoticeTimerRef.current = window.setTimeout(() => {
              replayNoticeTimerRef.current = null;
              setReplayFinishNotice(null);
            }, 6500);
          },
          onReplayPlaybackUpdate: (active, playing, timeSec, durationSec) => {
            setReplayActive(active);
            setReplayPlaying(playing);
            setReplayTimeSec(timeSec);
            setReplayDurationSec(durationSec);
          },
          onGameOver: (runSummary) => {
            const award = awardProgressionFromRun(progressionRef.current, {
              mapId: settingsRef.current.mapId,
              distanceMeters: runSummary.distanceMeters,
              score: runSummary.score,
              reason: runSummary.reason,
              raceRank: runSummary.raceRank,
              dragWinner: runSummary.dragWinner,
              dragPlayerTimeSec: runSummary.dragPlayerTimeSec,
              mapEarningRules: devPublicStateRef.current.mapEarnings ?? null,
            });
            progressionRef.current = award.nextProgression;
            setProgression(award.nextProgression);
            try {
              window.localStorage.setItem(
                STORAGE_PROGRESSION_KEY,
                JSON.stringify(award.nextProgression)
              );
            } catch {
              // ignore
            }
            setSummary({
              ...runSummary,
              rankPointsEarned: award.rankPointsEarned,
              skillPointsEarned: award.skillPointsEarned,
              cashEarned: award.cashEarned,
              rankedUp: award.rankedUp,
              newRankName: award.newRankName,
            });
            setBestScore(runSummary.bestScore);
            try {
              window.localStorage.setItem(STORAGE_BEST_KEY, String(runSummary.bestScore));
            } catch {
              // ignore
            }
            syncAccountProgressToServer(award.nextProgression, runSummary.bestScore);
            markLocalPlayerMutation(false);
            flushCloudPlayerSaveRef.current(false);
            refreshBetaAndLeaderboard();
            setPhase('gameover');
          },
        },
        progressionRef.current.stats
      );
    } catch (err) {
      setEngineInitError(
        err instanceof Error
          ? err.message
          : 'Could not initialize 3D WebGL renderer in this browser view.'
      );
      return;
    }

    setEngineInitError(null);
    engineRef.current = engine;
    if (!isAutostartRef.current && (!startupReady || !currentAccountRef.current)) {
      engine.setRenderingPaused(true);
    }
    engine.setDevMapHdris(devPublicStateRef.current.mapHdris ?? {});
    engine.setDevSprintConfig(
      devPublicStateRef.current.sprintConfig,
      devPublicStateRef.current.mtbSprintConfig,
      devPublicStateRef.current.sprintConfigs ?? {}
    );
    engine.setDevCharacterConfig(
      devPublicStateRef.current.characterConfig,
      devPublicStateRef.current.characterConfigs ?? {}
    );
    engine.setDevCameraConfig(devPublicStateRef.current.cameraConfig);
    engine.setDevBikeTunes(devPublicStateRef.current.bikeTunes ?? {});
    inputRef.current = engine.input;

    const rafId = requestAnimationFrame(() => setEngineReady(true));
    if (new URLSearchParams(window.location.search).get('autostart') === '1') {
      const seq = ++loadSeqRef.current;
      const profile = getMapLoadingProfile(settingsRef.current.mapId);
      setLoadingError(null);
      setLoadingProgress01(0);
      setLoadingStatus(profile.stages[0]?.status ?? 'Loading map…');
      document.body.dataset.state = 'loading';
      setPhase('loading');
      engine
        .openMapAndStart(({ progress01, status }) => {
          if (loadSeqRef.current !== seq) return;
          setLoadingProgress01(progress01);
          setLoadingStatus(status);
        })
        .then(() => {
          if (loadSeqRef.current !== seq) return;
          document.body.dataset.state = 'playing';
          setPhase('playing');
        })
        .catch((err) => {
          if (loadSeqRef.current !== seq) return;
          setLoadingError(err instanceof Error ? err.message : String(err));
        });
    }

    return () => {
      cancelAnimationFrame(rafId);
      if (bikeEngineSyncRafRef.current) {
        cancelAnimationFrame(bikeEngineSyncRafRef.current);
        bikeEngineSyncRafRef.current = 0;
      }
      engine.dispose();
      engineRef.current = null;
      inputRef.current = null;
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (isFullscreenActive()) {
      setUserQuitToPortrait(true);
      setDesiredFullscreen(false);
      clearFullscreenPopupGuard();
      await exitFullscreenLandscape();
    } else {
      setUserQuitToPortrait(false);
      const target = document.documentElement;
      setDesiredFullscreen(true, target);
      await enterFullscreenLandscape(target);
    }
    setIsFullscreen(isFullscreenActive());
  }, []);

  const handleQuitToPortrait = useCallback(async () => {
    setUserQuitToPortrait(true);
    setDesiredFullscreen(false);
    clearFullscreenPopupGuard();
    await exitFullscreenLandscape();
    setIsFullscreen(isFullscreenActive());
  }, []);

  useEffect(() => {
    const handleDocumentPointerDown = (e: PointerEvent) => {
      if ((e.target instanceof Element ? e.target : null)?.closest('[data-no-fullscreen-trigger="true"]')) {
        return;
      }
      if (!isFullscreenActive()) {
        setUserQuitToPortrait(false);
        setDesiredFullscreen(true, mainRef.current || document.documentElement);
        enterFullscreenLandscape(mainRef.current || document.documentElement).then(() => {
          setIsFullscreen(isFullscreenActive());
        });
      }
    };
    document.addEventListener('pointerdown', handleDocumentPointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown);
    };
  }, []);

  const persistSavedBuilds = useCallback(
    (next: SavedBikeBuild[]) => {
      savedBuildsRef.current = next;
      setSavedBuilds(next);
      try {
        window.localStorage.setItem(STORAGE_SAVED_BUILDS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      markLocalPlayerMutation(false);
      flushCloudPlayerSaveRef.current(true);
    },
    [markLocalPlayerMutation]
  );

  const beginCharacterSwitchLoading = useCallback((nextVariant: CharacterVariantId) => {
    const alreadyCached = Boolean(getCachedJayJoGlb(nextVariant));
    setBikeLoadError(null);
    setCharacterSwitchLoading({
      variantId: nextVariant,
      startedAtMs: Date.now(),
      minElapsed: false,
      progress01: alreadyCached ? 0.35 : 0.06,
    });
  }, []);

  const applyFullBikeConfig = useCallback((nextConfig: BikeConfig) => {
    const prevVariant = normalizeCharacterVariantId(bikeConfigRef.current.rider?.characterVariant);
    const cloned = cloneBikeConfig(
      sanitizeConfigWithPublicState(
        nextConfig,
        progressionRef.current,
        currentAccountRef.current,
        devPublicStateRef.current
      )
    );
    const nextVariant = normalizeCharacterVariantId(cloned.rider?.characterVariant);
    if (prevVariant !== nextVariant) {
      beginCharacterSwitchLoading(nextVariant);
    }
    bikeConfigRef.current = cloned;
    categoryBuildsRef.current = {
      ...categoryBuildsRef.current,
      [cloned.category]: cloneBikeConfig(cloned),
    };
    setBikeConfig(cloned);
    if (bikeEngineSyncRafRef.current) cancelAnimationFrame(bikeEngineSyncRafRef.current);
    bikeEngineSyncRafRef.current = requestAnimationFrame(() => {
      bikeEngineSyncRafRef.current = 0;
      engineRef.current?.updateBikeConfig(bikeConfigRef.current);
    });
    try {
      window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(cloned));
      window.localStorage.setItem(
        STORAGE_CATEGORY_BUILDS_KEY,
        JSON.stringify(categoryBuildsRef.current)
      );
    } catch {
      // ignore
    }
    markLocalPlayerMutation(true);
  }, [beginCharacterSwitchLoading, markLocalPlayerMutation]);

  const handleSwitchCategory = useCallback((targetCategory: BikeCategory) => {
    if (bikeConfigRef.current.category === targetCategory) return;
    const prevVariant = normalizeCharacterVariantId(bikeConfigRef.current.rider?.characterVariant);
    const savedCurrent = cloneBikeConfig(bikeConfigRef.current);
    const nextCategoryBuilds = {
      ...categoryBuildsRef.current,
      [savedCurrent.category]: savedCurrent,
    };
    const rawNextConfig = cloneBikeConfig(
      nextCategoryBuilds[targetCategory] ?? createDefaultCategoryBuilds()[targetCategory]
    );
    rawNextConfig.category = targetCategory;
    const nextConfig = sanitizeConfigWithPublicState(
      rawNextConfig,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    const nextVariant = normalizeCharacterVariantId(nextConfig.rider?.characterVariant);
    if (prevVariant !== nextVariant) {
      beginCharacterSwitchLoading(nextVariant);
    }
    const syncedCategoryBuilds = {
      ...nextCategoryBuilds,
      [nextConfig.category]: cloneBikeConfig(nextConfig),
    };
    categoryBuildsRef.current = syncedCategoryBuilds;
    bikeConfigRef.current = nextConfig;
    setBikeConfig(nextConfig);
    setActiveSavedBuildId(findMatchingSavedBuild(savedBuildsRef.current, nextConfig)?.id ?? null);
    if (bikeEngineSyncRafRef.current) {
      cancelAnimationFrame(bikeEngineSyncRafRef.current);
      bikeEngineSyncRafRef.current = 0;
    }
    engineRef.current?.updateBikeConfig(nextConfig);
    if (engineRef.current) {
      setActiveCogIndex(engineRef.current.getActiveCogIndex());
      setTargetCogIndex(engineRef.current.getShifterCogIndex());
    }
    try {
      window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(nextConfig));
      window.localStorage.setItem(STORAGE_CATEGORY_BUILDS_KEY, JSON.stringify(syncedCategoryBuilds));
    } catch {
      // ignore
    }
    markLocalPlayerMutation(true);
  }, [beginCharacterSwitchLoading, markLocalPlayerMutation]);

  const handleBikeChange = useCallback(
    (next: BikeConfig) => {
      if (next.category !== bikeConfigRef.current.category) {
        handleSwitchCategory(next.category);
        return;
      }
      applyFullBikeConfig(next);
    },
    [applyFullBikeConfig, handleSwitchCategory]
  );

  const handleSaveBikeBuild = useCallback(
    (name: string) => {
      const result = createSavedBuild(savedBuildsRef.current, name, bikeConfigRef.current);
      persistSavedBuilds(result.builds);
      setActiveSavedBuildId(result.saved.id);
    },
    [persistSavedBuilds]
  );

  const handleLoadBikeBuild = useCallback(
    (build: SavedBikeBuild) => {
      if (
        !getSavedBuildLoadability(
          build,
          settings.mapId === 'philippines-race',
          settings.mapId === 'drag-sprint'
        ).loadable
      ) {
        return;
      }
      const isDev = isDeveloperAccount(currentAccount);
      const pricing = devPublicState?.pricing;
      if (
        getBikeConfigRequiredItems(
          build.config,
          (id) => resolveCatalogItemPrice(pricing, id),
          progression.ownedItems,
          isDev,
          devPublicState?.customParts
        ).length > 0 &&
        !isDev
      ) {
        return;
      }
      const nextConfig = cloneBikeConfig(build.config);
      applyFullBikeConfig(nextConfig);
      setActiveSavedBuildId(build.id);
    },
    [
      settings.mapId,
      applyFullBikeConfig,
      currentAccount,
      devPublicState?.pricing,
      devPublicState?.customParts,
      progression.ownedItems,
    ]
  );

  const handleUpdateSavedBuild = useCallback(
    (id: string) => {
      const next = updateSavedBuild(savedBuildsRef.current, id, bikeConfigRef.current);
      persistSavedBuilds(next);
      setActiveSavedBuildId(id);
    },
    [persistSavedBuilds]
  );

  const handleRenameSavedBuild = useCallback(
    (id: string, nextName: string) => {
      const next = renameSavedBuild(savedBuilds, id, nextName);
      persistSavedBuilds(next);
    },
    [savedBuilds, persistSavedBuilds]
  );

  const handleDeleteSavedBuild = useCallback(
    (id: string) => {
      const next = deleteSavedBuild(savedBuilds, id);
      persistSavedBuilds(next);
      setActiveSavedBuildId((prev) => (prev === id ? null : prev));
    },
    [savedBuilds, persistSavedBuilds]
  );

  const handleImportBikeBuild = useCallback(
    (build: SavedBikeBuild) => {
      const check = getSavedBuildLoadability(
        build,
        settings.mapId === 'philippines-race',
        settings.mapId === 'drag-sprint'
      );
      const isDev = isDeveloperAccount(currentAccount);
      const pricing = devPublicState?.pricing;
      const missing = getBikeConfigRequiredItems(
        build.config,
        (id) => resolveCatalogItemPrice(pricing, id),
        progression.ownedItems,
        isDev,
        devPublicState?.customParts
      );
      if ((!check.loadable || missing.length > 0) && !isDev) return;
      const existingIndex = savedBuilds.findIndex((b) => b.id === build.id);
      let nextBuilds: SavedBikeBuild[];
      if (existingIndex >= 0) {
        nextBuilds = [...savedBuilds];
        nextBuilds[existingIndex] = build;
      } else {
        nextBuilds = [build, ...savedBuilds];
      }
      persistSavedBuilds(nextBuilds);
      handleLoadBikeBuild(build);
    },
    [
      savedBuilds,
      persistSavedBuilds,
      handleLoadBikeBuild,
      settings.mapId,
      devPublicState?.pricing,
      devPublicState?.customParts,
      progression.ownedItems,
      currentAccount,
    ]
  );

  const handleSettingsChange = useCallback(
    (next: GameSettings) => {
      const normalized = { ...next };
      setSettings(normalized);
      engineRef.current?.updateSettings(normalized);
      if (normalized.cameraPreset !== 'freecam') {
        setFreecamFollowBike(false);
        if (phase === 'playing') {
          setMontageOpen(false);
          setMontagePreviewing(false);
          montageRiderHiddenRef.current = false;
          setMontageRiderHidden(false);
          setFreecamDofVal(0);
          engineRef.current?.stopMontagePreview();
          engineRef.current?.cancelMontageRecording();
          engineRef.current?.setMontageRiderVisible(true);
          engineRef.current?.setMontageActive(false);
        }
      }
      if (normalized.mapId === 'philippines-race' && bikeConfigRef.current.category !== 'mtb') {
        handleSwitchCategory('mtb');
      } else if (normalized.mapId === 'drag-sprint' && bikeConfigRef.current.category !== 'fixie') {
        handleSwitchCategory('fixie');
      }
      try {
        window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(normalized));
      } catch {
        // ignore
      }
      markLocalPlayerMutation(false);
    },
    [phase, handleSwitchCategory, markLocalPlayerMutation]
  );

  const closeMontageStudio = useCallback(() => {
    const wasHiddenInMontage = montageRiderHiddenRef.current;
    montageRiderHiddenRef.current = false;
    setMontageOpen(false);
    setMontagePreviewing(false);
    setMontageRiderHidden(false);
    setFreecamDofVal(0);
    setMontageError(null);
    engineRef.current?.stopMontagePreview();
    engineRef.current?.cancelMontageRecording();
    engineRef.current?.setMontageRiderVisible(true);
    engineRef.current?.setMontageActive(false);
    if (
      wasHiddenInMontage &&
      montagePhaseRef.current === 'title' &&
      montageMenuModalRef.current === 'customize'
    ) {
      engineRef.current?.setCustomizerRiderVisible(true);
    }
    setFreecamFollowBike(engineRef.current?.getFreecamFollowTarget() ?? false);
  }, []);

  const startMapRun = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const sanitized = sanitizeConfigWithPublicState(
      bikeConfigRef.current,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    if (!areBikeConfigsEqual(sanitized, bikeConfigRef.current)) {
      applyFullBikeConfig(sanitized);
    }
    if (bikeEngineSyncRafRef.current) {
      cancelAnimationFrame(bikeEngineSyncRafRef.current);
      bikeEngineSyncRafRef.current = 0;
      engine.updateBikeConfig(bikeConfigRef.current);
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setUserQuitToPortrait(false);
    if (settingsRef.current.mobileFullscreenLandscape && isMobileOrTouchDevice()) {
      const target = document.documentElement;
      setDesiredFullscreen(true, target);
      enterFullscreenLandscape(target);
    }
    closeMontageStudio();
    setReplayActive(false);
    setReplayPlaying(false);
    setReplayTimeSec(0);
    setReplayDurationSec(0);
    setReplayRecordState('idle');
    setReplayRecordElapsedSec(0);
    setReplayFinishNotice(null);
    preReplayCameraPresetRef.current = null;
    setMenuModal('none');
    setCustomizerCamMode('orbit');
    setStandSpinning(false);
    setSummary(null);
    const seq = ++loadSeqRef.current;
    const profile = getMapLoadingProfile(settingsRef.current.mapId);
    setLoadingError(null);
    setLoadingProgress01(0);
    setLoadingStatus(profile.stages[0]?.status ?? 'Loading map…');
    document.body.dataset.state = 'loading';
    setPhase('loading');
    engine
      .openMapAndStart(({ progress01, status }) => {
        if (loadSeqRef.current !== seq) return;
        setLoadingProgress01(progress01);
        setLoadingStatus(status);
      })
      .then(() => {
        if (loadSeqRef.current !== seq) return;
        document.body.dataset.state = 'playing';
        setPhase('playing');
      })
      .catch((err) => {
        if (loadSeqRef.current !== seq) return;
        setLoadingError(err instanceof Error ? err.message : String(err));
      });
  }, [closeMontageStudio, applyFullBikeConfig]);

  const buildLocalDragProfile = useCallback((): DragRivalProfile => {
    const cfg = categoryBuildsRef.current.fixie ?? bikeConfigRef.current;
    const rankName = getRankTier(progressionRef.current.rankPoints).name;
    const acct = currentAccountRef.current;
    return {
      name: acct ? acct.username : `${rankName} Fixie`,
      frameColor: cfg.frameColor,
      accentColor: cfg.accentColor,
      jerseyId: cfg.rider.jerseyId,
      helmetColor: cfg.rider.helmetColor,
      frameset: cfg.frameset,
      ...(acct
        ? {
            betaSlot: acct.betaSlot,
            dsWins: progressionRef.current.dsWins ?? 0,
            dsLosses: progressionRef.current.dsLosses ?? 0,
            rankName,
          }
        : {}),
    };
  }, []);

  const triggerGlobalDevUpdateOverlay = useCallback(
    (minLoadingMs: number, nextPublic?: DevPublicState, accountsImported?: boolean) => {
      const durationMs = Math.max(DEV_UPDATE_LOADING_MIN_MS, Number(minLoadingMs) || 0);
      loadSeqRef.current++;
      setLoadingError(null);
      setDragQueueOpen(false);
      mpClientRef.current?.leaveDragSprintQueue();
      if (activeMpRoomRef.current) {
        mpClientRef.current?.leaveMultiplayerRoom();
        activeMpRoomRef.current = null;
        setActiveMpRoom(null);
        setMpChatMessages([]);
      }
      engineRef.current?.setMultiplayerActive(false);
      setMpBusy(false);
      setMpError(null);
      closeMontageStudio();
      setMenuModal('none');
      setCustomizerCamMode('orbit');
      setStandSpinning(false);
      setSummary(null);
      engineRef.current?.setCustomizing(false);
      engineRef.current?.setPhase('title');
      document.body.dataset.state = 'title';
      setPhase('title');
      if (nextPublic) syncPublicDevState(nextPublic);
      else refreshDevPublicState();
      if (accountsImported) refreshActiveAccountFromServerRef.current?.();
      if (devUpdateTimerRef.current !== null) window.clearTimeout(devUpdateTimerRef.current);
      setDevUpdateOverlay({
        untilMs: Date.now() + durationMs,
        totalDurationMs: durationMs,
      });
      devUpdateTimerRef.current = window.setTimeout(() => {
        devUpdateTimerRef.current = null;
        setDevUpdateOverlay(null);
      }, durationMs);
    },
    [closeMontageStudio, syncPublicDevState, refreshDevPublicState]
  );

  const startMapRunRef = useRef(startMapRun);
  const triggerGlobalDevUpdateOverlayRef = useRef(triggerGlobalDevUpdateOverlay);
  const syncPublicDevStateRef = useRef(syncPublicDevState);
  const refreshDevPublicStateRef = useRef(refreshDevPublicState);

  useEffect(() => {
    startMapRunRef.current = startMapRun;
  }, [startMapRun]);
  useEffect(() => {
    triggerGlobalDevUpdateOverlayRef.current = triggerGlobalDevUpdateOverlay;
  }, [triggerGlobalDevUpdateOverlay]);
  useEffect(() => {
    syncPublicDevStateRef.current = syncPublicDevState;
  }, [syncPublicDevState]);
  useEffect(() => {
    refreshDevPublicStateRef.current = refreshDevPublicState;
  }, [refreshDevPublicState]);

  useEffect(() => {
    return () => {
      if (devUpdateTimerRef.current !== null) window.clearTimeout(devUpdateTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const client = new DragMultiplayerClient();
    mpClientRef.current = client;
    if (authTokenRef.current) client.setAuthToken(authTokenRef.current);
    const unsubscribe = client.subscribe((ev) => {
      if (ev.type === 'presence' || ev.type === 'queue:waiting') {
        setActivePlayers(ev.snapshot.activePlayers);
        setWaitingInQueue(ev.snapshot.waitingInQueue);
        setWsConnected(ev.snapshot.connected);
        return;
      }
      if (ev.type === 'match:found') {
        setDragQueueOpen(false);
        engineRef.current?.prepareDragSprintMatch(ev.payload);
        startMapRunRef.current();
        return;
      }
      if (ev.type === 'opponent:state') {
        engineRef.current?.applyRemoteDragState(ev);
        return;
      }
      if (ev.type === 'match:restart') {
        if (ev.offender === 'opponent') {
          engineRef.current?.applyRemoteDragRestart(ev.falseStarts);
        }
        return;
      }
      if (ev.type === 'match:dq') {
        if (ev.offender === 'opponent') {
          engineRef.current?.applyRemoteDragDq();
        }
        return;
      }
      if (ev.type === 'opponent:finish') {
        engineRef.current?.applyRemoteDragFinish(ev.timeSec);
        return;
      }
      if (ev.type === 'opponent:left') {
        engineRef.current?.applyRemoteDragOpponentLeft();
        return;
      }
      if (ev.type === 'account:kicked') {
        forceAccountSignOutRef.current?.(
          ev.reason || 'Kicked from server by Developer Admin.',
          true
        );
        return;
      }
      if (ev.type === 'account:banned') {
        forceAccountSignOutRef.current?.(
          ev.reason ? `Account banned: ${ev.reason}` : 'Your account has been banned.',
          true
        );
        return;
      }
      if (ev.type === 'account:updated') {
        const cur = currentAccountRef.current;
        if (cur && ev.account && ev.account.id === cur.id) {
          currentAccountRef.current = ev.account;
          setCurrentAccount(ev.account);
          const nextProg = normalizePlayerProgression(ev.account.progression);
          skipNextProgSyncRef.current = true;
          progressionRef.current = nextProg;
          setProgression(nextProg);
          engineRef.current?.updatePlayerStats(nextProg.stats);
          try {
            window.localStorage.setItem(STORAGE_PROGRESSION_KEY, JSON.stringify(nextProg));
          } catch {
            // ignore
          }
          if (authTokenRef.current) {
            saveActiveDeviceSession({
              token: authTokenRef.current,
              account: ev.account,
              rememberOnDevice: true,
            });
          }
          markLocalPlayerMutation(false);
          flushCloudPlayerSaveRef.current(false);
        }
        return;
      }
      if (ev.type === 'dev:game_updated') {
        // Dev-only availability changes must never interrupt or kick regular players
        if (ev.devOnly && !isDeveloperAccount(currentAccountRef.current)) {
          return;
        }
        triggerGlobalDevUpdateOverlayRef.current(
          ev.minLoadingMs,
          ev.publicState,
          ev.accountsImported
        );
        return;
      }
      if (ev.type === 'dev:version_published' || ev.type === 'dev:public_state') {
        if (ev.publicState) syncPublicDevStateRef.current(ev.publicState);
        else refreshDevPublicStateRef.current();
        return;
      }
      if (ev.type === 'dev:maintenance_state') {
        void applyIncomingMaintenanceStateRef.current(ev.state);
        return;
      }
      if (ev.type === 'mp:rooms') {
        setMpRooms(ev.rooms);
        return;
      }
      if (ev.type === 'mp:room:joined') {
        setMpBusy(false);
        setMpError(null);
        activeMpRoomRef.current = ev.detail.summary;
        setActiveMpRoom(ev.detail.summary);
        setMpChatMessages(ev.detail.chat ?? []);
        setMenuModal('none');
        if (ev.resumed) {
          engineRef.current?.setMultiplayerActive(true);
          engineRef.current?.syncMultiplayerPlayers(ev.detail.players ?? [], ev.selfClientId);
          return;
        }
        if (settingsRef.current.mapId !== 'city') {
          const nextSettings: GameSettings = { ...settingsRef.current, mapId: 'city' };
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          engineRef.current?.updateSettings(nextSettings);
          try {
            window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(nextSettings));
          } catch {
            // ignore
          }
        }
        engineRef.current?.setMultiplayerActive(true);
        engineRef.current?.clearMultiplayerPlayers();
        for (const p of ev.detail.players ?? []) {
          engineRef.current?.upsertMultiplayerPlayer(p, ev.selfClientId);
        }
        startMapRunRef.current();
        return;
      }
      if (ev.type === 'mp:room:left') {
        activeMpRoomRef.current = null;
        setActiveMpRoom(null);
        setMpChatMessages([]);
        engineRef.current?.setMultiplayerActive(false);
        return;
      }
      if (ev.type === 'mp:room:summary') {
        setMpRooms((prev) => {
          const idx = prev.findIndex((r) => r.id === ev.summary.id);
          if (idx < 0) return prev;
          const next = [...prev];
          next[idx] = ev.summary;
          return next;
        });
        if (activeMpRoomRef.current?.id === ev.summary.id) {
          activeMpRoomRef.current = ev.summary;
          setActiveMpRoom(ev.summary);
        }
        return;
      }
      if (ev.type === 'mp:player:joined') {
        if (activeMpRoomRef.current?.id === ev.roomId) {
          engineRef.current?.upsertMultiplayerPlayer(
            ev.player,
            mpClientRef.current?.getSelfClientId() ?? null
          );
        }
        return;
      }
      if (ev.type === 'mp:player:migrated') {
        if (activeMpRoomRef.current?.id === ev.roomId) {
          engineRef.current?.migrateMultiplayerPlayer(
            ev.oldClientId,
            ev.player,
            mpClientRef.current?.getSelfClientId() ?? null
          );
        }
        return;
      }
      if (ev.type === 'mp:player:left') {
        if (activeMpRoomRef.current?.id === ev.roomId) {
          engineRef.current?.removeMultiplayerPlayer(ev.clientId);
        }
        return;
      }
      if (ev.type === 'mp:player:state') {
        if (activeMpRoomRef.current?.id === ev.roomId) {
          engineRef.current?.upsertMultiplayerPlayer(
            ev.player,
            mpClientRef.current?.getSelfClientId() ?? null
          );
        }
        return;
      }
      if (ev.type === 'mp:chat:message') {
        setMpChatMessages((prev) => {
          if (prev.some((m) => m.id === ev.message.id)) return prev;
          const next = [...prev, ev.message];
          return next.length > 60 ? next.slice(-60) : next;
        });
        return;
      }
      if (ev.type === 'mp:error') {
        setMpBusy(false);
        setMpError(ev.message);
      }
    });
    client.connect();
    return () => {
      unsubscribe();
      client.dispose();
      mpClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!dragQueueOpen) return;
    const id = window.setInterval(() => {
      setDragQueueElapsedSec((Date.now() - dragQueueStartMsRef.current) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [dragQueueOpen]);

  const handlePlay = useCallback(() => {
    if (!engineRef.current) return;
    const sanitized = sanitizeConfigWithPublicState(
      bikeConfigRef.current,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    if (!areBikeConfigsEqual(sanitized, bikeConfigRef.current)) {
      applyFullBikeConfig(sanitized);
    }
    if (settingsRef.current.mapId === 'drag-sprint') {
      if (bikeConfigRef.current.category !== 'fixie') handleSwitchCategory('fixie');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      closeMontageStudio();
      setMenuModal('none');
      setCustomizerCamMode('orbit');
      setStandSpinning(false);
      setSummary(null);
      mpClientRef.current?.leaveDragSprintQueue();
      dragQueueStartMsRef.current = Date.now();
      setDragQueueElapsedSec(0);
      setDragQueueOpen(true);
      mpClientRef.current?.joinDragSprintQueue(buildLocalDragProfile(), false, authTokenRef.current);
      return;
    }
    startMapRun();
  }, [
    applyFullBikeConfig,
    handleSwitchCategory,
    closeMontageStudio,
    buildLocalDragProfile,
    startMapRun,
  ]);

  const handleRaceBotNow = useCallback(() => {
    mpClientRef.current?.forceBotMatch();
  }, []);

  const handleCancelDragQueue = useCallback(() => {
    mpClientRef.current?.leaveDragSprintQueue();
    setDragQueueOpen(false);
  }, []);

  const handlePause = useCallback(() => {
    if (phase !== 'playing') return;
    setMontagePreviewing(false);
    engineRef.current?.stopMontagePreview();
    engineRef.current?.cancelMontageRecording();
    engineRef.current?.setPhase('paused');
    setPhase('paused');
  }, [phase]);

  const handleResume = useCallback(() => {
    if (phase !== 'paused') return;
    setMenuModal('none');
    engineRef.current?.setPhase('playing');
    setPhase('playing');
  }, [phase]);

  const handleReturnToMenu = useCallback(() => {
    const wasInMap =
      phaseRef.current === 'playing' ||
      phaseRef.current === 'loading' ||
      phaseRef.current === 'gameover';

    // Persist local progress & build state immediately before leaving the map
    try {
      window.localStorage.setItem(STORAGE_BEST_KEY, String(bestScoreRef.current));
      window.localStorage.setItem(STORAGE_PROGRESSION_KEY, JSON.stringify(progressionRef.current));
      window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(bikeConfigRef.current));
      window.localStorage.setItem(
        STORAGE_CATEGORY_BUILDS_KEY,
        JSON.stringify(categoryBuildsRef.current)
      );
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settingsRef.current));
    } catch {
      // ignore storage errors
    }
    if (cloudUserRef.current) {
      savePendingPlayerCloudSave(
        cloudUserRef.current.uid,
        buildLocalCloudSavePayload(),
        'map-exit'
      );
    }

    loadSeqRef.current++;
    setLoadingError(null);
    setDragQueueOpen(false);
    mpClientRef.current?.leaveDragSprintQueue();
    if (activeMpRoomRef.current) {
      mpClientRef.current?.leaveMultiplayerRoom();
      activeMpRoomRef.current = null;
      setActiveMpRoom(null);
      setMpChatMessages([]);
    }
    engineRef.current?.setMultiplayerActive(false);
    setMpBusy(false);
    setMpError(null);
    closeMontageStudio();
    setReplayActive(false);
    setReplayPlaying(false);
    setReplayTimeSec(0);
    setReplayDurationSec(0);
    setReplayRecordState('idle');
    setReplayRecordElapsedSec(0);
    setReplayFinishNotice(null);
    preReplayCameraPresetRef.current = null;
    setMenuModal('none');
    setCustomizerCamMode('orbit');
    setStandSpinning(false);
    setSummary(null);
    engineRef.current?.setCustomizing(false);
    engineRef.current?.setPhase('title');
    document.body.dataset.state = 'title';
    setPhase('title');

    if (wasInMap && !isAutostartRef.current) {
      void runJoinAssetDownload('return');
    }
  }, [buildLocalCloudSavePayload, closeMontageStudio, runJoinAssetDownload]);

  const handleOpenMultiplayer = useCallback(() => {
    const isDev = isDeveloperAccount(currentAccountRef.current);
    const mpAvail = isCatalogItemAvailableForUser(
      devPublicStateRef.current.availability,
      'feature:multiplayer',
      isDev,
      true
    );
    if (!mpAvail) return;
    setMpBusy(false);
    setMpError(null);
    setMenuModal('multiplayer');
    void mpClientRef.current?.requestRoomsList();
  }, []);

  const buildLocalMultiplayerPayload = useCallback(() => {
    const sanitized = sanitizeConfigWithPublicState(
      bikeConfigRef.current,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    if (!areBikeConfigsEqual(sanitized, bikeConfigRef.current)) {
      applyFullBikeConfig(sanitized);
    }
    const playerName =
      currentAccountRef.current?.username ||
      `${getRankTier(progressionRef.current.rankPoints).name} Rider`;
    return {
      playerName,
      appearance: extractBikeAppearance(sanitized),
    };
  }, [applyFullBikeConfig]);

  const handleOpenCustomize = useCallback(() => {
    const sanitized = sanitizeConfigWithPublicState(
      bikeConfigRef.current,
      progressionRef.current,
      currentAccountRef.current,
      devPublicStateRef.current
    );
    if (!areBikeConfigsEqual(sanitized, bikeConfigRef.current)) {
      applyFullBikeConfig(sanitized);
    }
    closeMontageStudio();
    setCustomizerCamMode('orbit');
    setStandSpinning(false);
    setMenuModal('customize');
    preloadCockpitModels();
    if (bikeConfigRef.current.category === 'mtb') preloadMtbModels();
    if (engineRef.current) {
      setActiveCogIndex(engineRef.current.getActiveCogIndex());
      setTargetCogIndex(engineRef.current.getShifterCogIndex());
      engineRef.current.setStandCrankSpin(false);
      engineRef.current.setCustomizerRiderVisible(false);
    }
    engineRef.current?.setCustomizing(true);
  }, [applyFullBikeConfig, closeMontageStudio]);

  const handleCloseCustomize = useCallback(() => {
    closeMontageStudio();
    setPreviewBikeConfig(null);
    setCustomizerCamMode('orbit');
    setFreecamFollowBike(false);
    setStandSpinning(false);
    setMenuModal('none');
    engineRef.current?.setStandCrankSpin(false);
    engineRef.current?.setCustomizerRiderVisible(false);
    engineRef.current?.setCustomizing(false);
    if (cloudPlayerSaveTimerRef.current !== null) {
      flushCloudPlayerSaveRef.current(false);
    }
  }, [closeMontageStudio]);

  const handleCustomizerCamModeChange = useCallback(
    (mode: CustomizerCamMode) => {
      setCustomizerCamMode(mode);
      engineRef.current?.setCustomizerCamMode(mode);
      if (mode !== 'freecam') closeMontageStudio();
    },
    [closeMontageStudio]
  );

  const handleFreecamKey = useCallback(
    (key: FreecamControlKey, pressed: boolean) => {
      engineRef.current?.setFreecamKey(key, pressed);
    },
    []
  );

  const handleFreecamZoomStep = useCallback((delta: number) => {
    engineRef.current?.nudgeFreecamZoom(delta < 0 ? -1 : 1);
  }, []);

  const handleResetWorkshopFreecam = useCallback(() => {
    engineRef.current?.resetWorkshopFreecam();
  }, []);

  const handleFreecamSpeedChange = useCallback(
    (nextSpeed: number) => {
      handleSettingsChange({
        ...settingsRef.current,
        freecamSpeed: clampFreecamSpeed(nextSpeed),
      });
    },
    [handleSettingsChange]
  );

  const handleShiftGear = useCallback((delta: -1 | 1) => {
    engineRef.current?.shiftGear(delta);
    if (engineRef.current) {
      setActiveCogIndex(engineRef.current.getActiveCogIndex());
      setTargetCogIndex(engineRef.current.getShifterCogIndex());
    }
  }, []);

  const handleSetCogIndex = useCallback((idx: number) => {
    const clamped = clampMtbCogIndex(idx);
    engineRef.current?.setActiveCogIndex(clamped);
    if (engineRef.current) {
      setActiveCogIndex(engineRef.current.getActiveCogIndex());
      setTargetCogIndex(engineRef.current.getShifterCogIndex());
    }
  }, []);

  const handleToggleStandSpin = useCallback(() => {
    setStandSpinning((prev) => {
      const next = !prev;
      engineRef.current?.setStandCrankSpin(next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    handleSettingsChange({
      ...settings,
      soundEnabled: !settings.soundEnabled,
    });
  }, [settings, handleSettingsChange]);

  const handleResetFirstPersonLook = useCallback(() => {
    engineRef.current?.resetFirstPersonLook();
  }, []);

  const handleCycleCamera = useCallback(() => {
    const order: CameraPreset[] = [
      'chase',
      'low',
      'side',
      'cockpit',
      'chest',
      'firstperson',
      'orbit',
      'freecam',
    ];
    const nextPreset = order[(order.indexOf(settings.cameraPreset) + 1) % order.length];
    handleSettingsChange({
      ...settings,
      cameraPreset: nextPreset,
    });
  }, [settings, handleSettingsChange]);

  const handleToggleMontage = useCallback(() => {
    if (montageOpen) {
      closeMontageStudio();
      return;
    }
    if (phase === 'title' && menuModal === 'customize' && customizerCamMode !== 'freecam') {
      setCustomizerCamMode('freecam');
      engineRef.current?.setCustomizerCamMode('freecam');
    } else if (phase === 'playing' && settings.cameraPreset !== 'freecam') {
      handleSettingsChange({
        ...settings,
        cameraPreset: 'freecam',
      });
    }
    montageRiderHiddenRef.current = false;
    setMontageRiderHidden(false);
    engineRef.current?.setMontageRiderVisible(true);
    engineRef.current?.setMontageActive(true);
    setMontageOpen(true);
  }, [montageOpen, closeMontageStudio, phase, menuModal, customizerCamMode, settings, handleSettingsChange]);

  const handleToggleMontageRider = useCallback(() => {
    setMontageRiderHidden((prev) => {
      const next = !prev;
      montageRiderHiddenRef.current = next;
      if (phase === 'playing') engineRef.current?.setMontageRiderVisible(!next);
      else if (phase === 'title' && menuModal === 'customize') {
        engineRef.current?.setCustomizerRiderVisible(!next);
      }
      return next;
    });
  }, [phase, menuModal]);

  const handleTotalMontageDurationChange = useCallback((sec: number) => {
    const clampedTotal = clampMontageTotalDuration(sec);
    setMontageTotalDurationSec(clampedTotal);
    setMontagePlayheadSec((prev) => Math.min(prev, clampedTotal));
    setMontageKeyframes((prev) =>
      sortMontageKeyframes(
        prev.map((kf, idx) => ({
          ...kf,
          timeSec: clampMontageTimestamp(
            typeof kf.timeSec === 'number'
              ? kf.timeSec
              : idx === 0
              ? 0
              : Math.min(clampedTotal, idx * 2),
            clampedTotal
          ),
        }))
      )
    );
  }, []);

  const handleScrubMontageTime = useCallback(
    (timeSec: number) => {
      const clamped = clampMontageTimestamp(timeSec, montageTotalDurationSec);
      setMontagePreviewing(false);
      setMontagePlayheadSec(clamped);
      const sample = engineRef.current?.scrubMontageTime(
        clamped,
        montageKeyframes,
        montageTotalDurationSec
      );
      if (sample) {
        setFreecamTiltVal(Math.round(sample.tilt ?? 0));
        setFreecamDofVal(clampMontageDof(sample.dof));
        setFreecamFollowBike(Boolean(sample.followTarget));
      }
    },
    [montageKeyframes, montageTotalDurationSec]
  );

  const handleAddMontageKeyframe = useCallback(
    (timeSecOverride?: number) => {
      const pose = engineRef.current?.getFreecamPose();
      if (!pose) return;
      const t = clampMontageTimestamp(
        timeSecOverride !== undefined ? timeSecOverride : montagePlayheadSec,
        montageTotalDurationSec
      );
      const id = `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setMontageError(null);
      setMontageSelectedKfId(id);
      setMontagePlayheadSec(t);
      setMontageKeyframes((prev) =>
        sortMontageKeyframes([
          ...prev,
          {
            id,
            ...pose,
            timeSec: t,
            durationSec: 2,
            easing: 'easeInOut',
          },
        ])
      );
    },
    [montagePlayheadSec, montageTotalDurationSec]
  );

  const handleUpdateMontageKeyframePose = useCallback((id: string) => {
    const pose = engineRef.current?.getFreecamPose();
    if (!pose) return;
    setMontageKeyframes((prev) => prev.map((k) => (k.id === id ? { ...k, ...pose } : k)));
  }, []);

  const handleUpdateMontageKeyframeConfig = useCallback(
    (id: string, patch: Partial<MontageKeyframe>) => {
      if (patch.tilt !== undefined && id === montageSelectedKfId) {
        setFreecamTiltVal(patch.tilt);
        engineRef.current?.setFreecamTilt(patch.tilt);
      }
      const nextDof = patch.dof !== undefined ? clampMontageDof(patch.dof) : undefined;
      if (nextDof !== undefined) {
        setFreecamDofVal(nextDof);
        engineRef.current?.setFreecamDof(nextDof);
      }
      setMontageKeyframes((prev) =>
        sortMontageKeyframes(
          prev.map((k) => {
            if (k.id !== id) return k;
            const nextTime =
              patch.timeSec !== undefined
                ? clampMontageTimestamp(patch.timeSec, montageTotalDurationSec)
                : k.timeSec;
            return {
              ...k,
              ...patch,
              ...(nextDof !== undefined ? { dof: nextDof } : {}),
              timeSec: nextTime,
            };
          })
        )
      );
    },
    [montageTotalDurationSec, montageSelectedKfId]
  );

  const handleDeleteMontageKeyframe = useCallback((id: string) => {
    setMontageKeyframes((prev) => prev.filter((k) => k.id !== id));
    setMontageSelectedKfId((prev) => (prev === id ? null : prev));
  }, []);

  const handleJumpToMontageKeyframe = useCallback((kf: MontageKeyframe) => {
    setMontagePreviewing(false);
    setMontageSelectedKfId(kf.id);
    if (typeof kf.timeSec === 'number') setMontagePlayheadSec(kf.timeSec);
    setFreecamTiltVal(kf.tilt ?? 0);
    setFreecamDofVal(clampMontageDof(kf.dof));
    setFreecamFollowBike(Boolean(kf.followTarget));
    engineRef.current?.stopMontagePreview();
    engineRef.current?.setFreecamPose(kf);
  }, []);

  const handleClearMontageKeyframes = useCallback(() => {
    setMontagePreviewing(false);
    setMontageSelectedKfId(null);
    setMontagePlayheadSec(0);
    setFreecamDofVal(0);
    engineRef.current?.stopMontagePreview();
    engineRef.current?.setFreecamDof(0);
    setMontageKeyframes([]);
  }, []);

  const handleToggleMontagePreview = useCallback(() => {
    if (!engineRef.current) return;
    if (montagePreviewing) {
      engineRef.current.stopMontagePreview();
      setMontagePreviewing(false);
      return;
    }
    if (montageKeyframes.length < 2) {
      setMontageError('Add at least 2 keyframes to preview.');
      return;
    }
    setMontageError(null);
    setMontagePreviewTime(0);
    setMontagePreviewing(true);
    engineRef.current.startMontagePreview(
      montageKeyframes,
      {
        onProgress: (t) => {
          setMontagePreviewTime(t);
          setMontagePlayheadSec(t);
        },
        onComplete: () => {
          setMontagePreviewing(false);
          setMontagePreviewTime(0);
          setFreecamFollowBike(engineRef.current?.getFreecamFollowTarget() ?? false);
        },
      },
      montageTotalDurationSec
    );
  }, [montagePreviewing, montageKeyframes, montageTotalDurationSec]);

  const handleStartMontageRecord = useCallback(async () => {
    if (!engineRef.current || montageRecording) return;
    if (montageKeyframes.length < 2) {
      setMontageError('Add at least 2 keyframes to record MP4.');
      return;
    }
    setMontageError(null);
    setMontagePreviewing(false);
    engineRef.current.stopMontagePreview();
    setMontageRecording(true);
    setMontageRecordProgress(0);
    setMontageRecordTime(0);
    beginFullscreenPopupGuard(document.documentElement, 35_000);
    try {
      const result = await engineRef.current.recordMontageMp4(
        montageKeyframes,
        montagePortrait,
        (progress01, curSec, totalSec) => {
          setMontageRecordProgress(progress01);
          setMontageRecordTime(curSec);
          setMontageRecordTotal(totalSec);
        },
        montageTotalDurationSec,
        montagePortraitResolution
      );
      if (montageExportUrlRef.current) URL.revokeObjectURL(montageExportUrlRef.current);
      const url = URL.createObjectURL(result.blob);
      montageExportUrlRef.current = url;
      const filename = `brakeless-${montagePortrait ? `portrait-${montagePortraitResolution}` : 'landscape-16x9'}-${Date.now()}.${result.extension}`;
      setMontageLastExport({ url, filename, result });
      triggerProtectedDownload({
        url,
        blob: result.blob,
        filename,
        targetEl: document.documentElement,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/cancelled/i.test(msg)) setMontageError(msg);
    } finally {
      setMontageRecording(false);
      setMontageRecordProgress(0);
    }
  }, [
    montageRecording,
    montageKeyframes,
    montagePortrait,
    montagePortraitResolution,
    montageTotalDurationSec,
  ]);

  const handleCancelMontageRecord = useCallback(() => {
    engineRef.current?.cancelMontageRecording();
  }, []);

  const handleFreecamTiltChange = useCallback((tilt: number) => {
    setFreecamTiltVal(tilt);
    engineRef.current?.setFreecamTilt(tilt);
  }, []);

  const handleFreecamDofChange = useCallback((dof: number) => {
    const clamped = clampMontageDof(dof);
    setFreecamDofVal(clamped);
    engineRef.current?.setFreecamDof(clamped);
  }, []);

  const handleToggleFreecamFollowBike = useCallback(() => {
    setFreecamFollowBike((prev) => {
      const next = !prev;
      engineRef.current?.setFreecamFollowTarget(next);
      return next;
    });
  }, []);

  const handleCapturePhoto = useCallback(
    async (format: 'landscape' | 'portrait') => {
      if (!engineRef.current) return;
      setMontageError(null);
      try {
        const { blob, filename } = await engineRef.current.captureSnapshot(
          format,
          freecamDofVal,
          '1080x1920'
        );
        const url = URL.createObjectURL(blob);
        triggerProtectedDownload({
          url,
          blob,
          filename,
          targetEl: document.documentElement,
        });
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        setMontageError(err instanceof Error ? err.message : String(err));
      }
    },
    [freecamDofVal]
  );

  const handleDismissMontageExport = useCallback(() => {
    if (montageExportUrlRef.current) {
      URL.revokeObjectURL(montageExportUrlRef.current);
      montageExportUrlRef.current = null;
    }
    setMontageLastExport(null);
  }, []);

  const handleArmClipRecord = useCallback((durationSec: number) => {
    const clamped = clampGameplayClipDuration(durationSec);
    setReplayClipDurationSec(clamped);
    setReplayFinishNotice(null);
    engineRef.current?.armGameplayClipRecord(clamped);
  }, []);

  const handleDisarmClipRecord = useCallback(() => {
    engineRef.current?.disarmGameplayClipRecord();
  }, []);

  const handleStartClipRecord = useCallback(() => {
    setReplayFinishNotice(null);
    engineRef.current?.startGameplayClipRecording();
  }, []);

  const handleStopClipRecord = useCallback(() => {
    engineRef.current?.stopGameplayClipRecording();
  }, []);

  const handlePlayReplayFreecam = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !recordedClip) return;
    if (!replayActive) preReplayCameraPresetRef.current = settingsRef.current.cameraPreset;
    if (!engine.enterReplayPlaybackMode(recordedClip)) return;
    const range = engine.getReplayTrimRange();
    setReplayTrimStartSec(range.trimStartSec);
    setReplayTrimEndSec(range.trimEndSec);
    closeMontageStudio();
    setSettings((prev) => ({ ...prev, cameraPreset: 'freecam' }));
    setMenuModal('none');
    engine.setPhase('playing');
    setPhase('playing');
  }, [recordedClip, replayActive, closeMontageStudio]);

  const handlePlayReplayMontage = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !recordedClip) return;
    if (!replayActive) preReplayCameraPresetRef.current = settingsRef.current.cameraPreset;
    if (!engine.enterReplayPlaybackMode(recordedClip)) return;
    const range = engine.getReplayTrimRange();
    setReplayTrimStartSec(range.trimStartSec);
    setReplayTrimEndSec(range.trimEndSec);
    setSettings((prev) => ({ ...prev, cameraPreset: 'freecam' }));
    setMontagePlayheadSec(0);
    setMontagePreviewing(false);
    montageRiderHiddenRef.current = false;
    setMontageRiderHidden(false);
    setFreecamDofVal(0);
    setMontageError(null);
    engine.setFreecamDof(0);
    engine.setMontageRiderVisible(true);
    engine.setMontageActive(true);
    setMontageOpen(true);
    setMenuModal('none');
    engine.setPhase('playing');
    setPhase('playing');
  }, [recordedClip, replayActive]);

  const handleReplayTrimChange = useCallback(
    (
      startSec: number,
      endSec: number,
      previewSeekSec?: number,
      anchor: 'start' | 'end' = 'start'
    ) => {
      const engine = engineRef.current;
      const normalized = engine
        ? engine.setReplayTrimRange(startSec, endSec, anchor)
        : normalizeReplayTrimRange(replayDurationSec, startSec, endSec, anchor);
      setReplayTrimStartSec(normalized.trimStartSec);
      setReplayTrimEndSec(normalized.trimEndSec);
      if (previewSeekSec !== undefined && engine) {
        const clampedSeek = Math.max(
          normalized.trimStartSec,
          Math.min(normalized.trimEndSec, previewSeekSec)
        );
        engine.scrubReplayTime(clampedSeek);
      }
    },
    [replayDurationSec]
  );

  const handleMatchDurationToReplayTrim = useCallback(() => {
    const span = Math.max(1, Math.round(replayTrimEndSec - replayTrimStartSec));
    handleTotalMontageDurationChange(span);
  }, [replayTrimStartSec, replayTrimEndSec, handleTotalMontageDurationChange]);

  const handleExitReplay = useCallback(() => {
    const engine = engineRef.current;
    closeMontageStudio();
    engine?.exitReplayPlaybackMode();
    const restorePreset = preReplayCameraPresetRef.current;
    preReplayCameraPresetRef.current = null;
    if (restorePreset) {
      setSettings((prev) => ({ ...prev, cameraPreset: restorePreset }));
    }
    setReplayActive(false);
    setReplayPlaying(false);
    setReplayTimeSec(0);
    setReplayDurationSec(0);
    setReplayTrimStartSec(0);
    setReplayTrimEndSec(0);
    if (phase === 'paused') {
      setMenuModal('none');
      engine?.setPhase('playing');
      setPhase('playing');
    }
  }, [closeMontageStudio, phase]);

  const handleClearRecordedClip = useCallback(() => {
    if (replayActive) handleExitReplay();
    engineRef.current?.clearRecordedReplayClip();
    setRecordedClip(null);
    setReplayFinishNotice(null);
  }, [replayActive, handleExitReplay]);

  const handleToggleReplayPlay = useCallback(() => {
    engineRef.current?.setReplayPlaying(!replayPlaying);
  }, [replayPlaying]);

  const handleScrubReplayTime = useCallback((sec: number) => {
    engineRef.current?.scrubReplayTime(sec);
  }, []);

  const handleToggleReplayLoop = useCallback(() => {
    setReplayLoop((prev) => {
      const next = !prev;
      engineRef.current?.setReplayLoop(next);
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (montageExportUrlRef.current) URL.revokeObjectURL(montageExportUrlRef.current);
      if (replayNoticeTimerRef.current !== null) window.clearTimeout(replayNoticeTimerRef.current);
    };
  }, []);

  const handleToggleAero = useCallback(() => {
    engineRef.current?.toggleAeroMode();
  }, []);

  const handleAllocateSkill = useCallback(
    (skill: SkillKey, amount = 1) => {
      setProgression((prev) => allocateSkillPoint(prev, skill, amount));
      markLocalPlayerMutation(false);
    },
    [markLocalPlayerMutation]
  );

  const handleRespecSkills = useCallback(() => {
    setProgression((prev) => respecPlayerSkills(prev));
    markLocalPlayerMutation(false);
  }, [markLocalPlayerMutation]);

  const handlePurchaseCatalogItem = useCallback(
    async (itemId: string, price: number): Promise<{ ok: boolean; error?: string }> => {
      const token = authTokenRef.current;
      const acct = currentAccountRef.current;
      if (token && acct) {
        try {
          const res = await fetch('/api/shop/purchase', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ itemId }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.status === 403 && data?.banned) {
            const banMsg =
              typeof data?.error === 'string'
                ? data.error
                : `Account banned${data?.bannedReason ? `: ${data.bannedReason}` : '.'}`;
            forceAccountSignOutRef.current?.(banMsg, true);
            return { ok: false, error: banMsg };
          }
          if (!res.ok || !data?.ok || !data?.account) {
            if (data?.publicState) syncPublicDevState(data.publicState);
            return {
              ok: false,
              error: typeof data?.error === 'string' ? data.error : 'Could not complete purchase.',
            };
          }
          const updatedAcct = data.account as PlayerAccountPublic;
          const updatedBackup = data.accountBackup;
          const nextProg = normalizePlayerProgression(updatedAcct.progression);
          currentAccountRef.current = updatedAcct;
          setCurrentAccount(updatedAcct);
          skipNextProgSyncRef.current = true;
          progressionRef.current = nextProg;
          setProgression(nextProg);
          engineRef.current?.updatePlayerStats(nextProg.stats);
          try {
            window.localStorage.setItem(STORAGE_PROGRESSION_KEY, JSON.stringify(nextProg));
          } catch {
            // ignore
          }
          saveActiveDeviceSession({
            token,
            account: updatedAcct,
            accountBackup: updatedBackup,
            rememberOnDevice: true,
          });
          if (data.publicState) syncPublicDevState(data.publicState);
          markLocalPlayerMutation(false);
          flushCloudPlayerSave(true);
          return { ok: true };
        } catch {
          return {
            ok: false,
            error: 'Network error communicating with shop server.',
          };
        }
      }
      const result = purchaseCatalogItem(progressionRef.current, itemId, price);
      if (!result.ok) return { ok: false, error: result.error };
      progressionRef.current = result.nextProgression;
      setProgression(result.nextProgression);
      try {
        window.localStorage.setItem(
          STORAGE_PROGRESSION_KEY,
          JSON.stringify(result.nextProgression)
        );
      } catch {
        // ignore
      }
      syncAccountProgressToServer(result.nextProgression, bestScore);
      markLocalPlayerMutation(false);
      flushCloudPlayerSave(true);
      return { ok: true };
    },
    [bestScore, flushCloudPlayerSave, markLocalPlayerMutation, syncAccountProgressToServer, syncPublicDevState]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Escape' && dragQueueOpen) {
        e.preventDefault();
        handleCancelDragQueue();
        return;
      }
      if (e.code === 'Escape' && menuModal !== 'none') {
        e.preventDefault();
        if (menuModal === 'customize') handleCloseCustomize();
        else setMenuModal('none');
        return;
      }
      if (!currentAccountRef.current && !isAutostartRef.current) return;
      if (phase === 'title' && menuModal === 'none' && !dragQueueOpen) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handlePlay();
        }
      } else if (phase === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          if (e.code === 'Escape' && montageOpen) closeMontageStudio();
          else handlePause();
        } else if (e.code === 'KeyM') {
          handleToggleSound();
        } else if (e.code === 'KeyC') {
          handleCycleCamera();
        }
      } else if (phase === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          handleResume();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    menuModal,
    montageOpen,
    dragQueueOpen,
    handlePlay,
    handleCancelDragQueue,
    handlePause,
    handleResume,
    handleCloseCustomize,
    closeMontageStudio,
    handleToggleSound,
    handleCycleCamera,
  ]);

  const handleAccountAuthenticated = useCallback(
    (payload: AccountAuthResult & { rememberOnDevice?: boolean }) => {
      accountHydratedRef.current = false;
      setAuthNoticeBanner(null);
      authTokenRef.current = payload.token;
      mpClientRef.current?.setAuthToken(payload.token);
      currentAccountRef.current = payload.account;
      setCurrentAccount(payload.account);
      setBetaStatus(payload.betaStatus);
      setLastUsername(payload.account.username);
      saveActiveDeviceSession({
        token: payload.token,
        account: payload.account,
        accountBackup: payload.accountBackup,
        rememberOnDevice: payload.rememberOnDevice !== false,
      });

      const rawLoadedProg = normalizePlayerProgression(payload.account.progression);
      const cloudReadyForActiveUser =
        Boolean(cloudUserRef.current) &&
        cloudHydratedUidRef.current === cloudUserRef.current?.uid;
      const shouldMergeWithActiveCloud = cloudReadyForActiveUser;
      const loadedProg = shouldMergeWithActiveCloud
        ? mergePlayerProgressionData(progressionRef.current, rawLoadedProg)
        : rawLoadedProg;
      progressionRef.current = loadedProg;
      setProgression(loadedProg);
      engineRef.current?.updatePlayerStats(loadedProg.stats);
      const rawLoadedBest = Math.max(0, Math.floor(Number(payload.account.bestScore) || 0));
      const loadedBest = shouldMergeWithActiveCloud
        ? Math.max(bestScoreRef.current, rawLoadedBest)
        : rawLoadedBest;
      bestScoreRef.current = loadedBest;
      setBestScore(loadedBest);

      if (payload.account.categoryBuilds && !(cloudReadyForActiveUser && payload.isNewSignup)) {
        const rawCats = normalizeCategoryBuilds(payload.account.categoryBuilds);
        categoryBuildsRef.current = {
          fixie: sanitizeConfigWithPublicState(
            rawCats.fixie,
            loadedProg,
            payload.account,
            devPublicStateRef.current
          ),
          mtb: sanitizeConfigWithPublicState(
            rawCats.mtb,
            loadedProg,
            payload.account,
            devPublicStateRef.current
          ),
        };
      }

      const prevBike = bikeConfigRef.current;
      let nextSanitizedChangedFromServer = false;
      if (payload.account.bikeConfig && !(cloudReadyForActiveUser && payload.isNewSignup)) {
        const rawBike = normalizeBikeConfig(payload.account.bikeConfig);
        const nextBike = sanitizeConfigWithPublicState(
          rawBike,
          loadedProg,
          payload.account,
          devPublicStateRef.current
        );
        nextSanitizedChangedFromServer = !areBikeConfigsEqual(rawBike, nextBike);
        const changedActiveBike = !areBikeConfigsEqual(nextBike, prevBike);
        bikeConfigRef.current = nextBike;
        categoryBuildsRef.current = {
          ...categoryBuildsRef.current,
          [nextBike.category]: cloneBikeConfig(nextBike),
        };
        if (changedActiveBike) {
          setBikeConfig(nextBike);
          engineRef.current?.updateBikeConfig(nextBike);
        }
      } else {
        const nextBike = sanitizeConfigWithPublicState(
          prevBike,
          loadedProg,
          payload.account,
          devPublicStateRef.current
        );
        if (!areBikeConfigsEqual(nextBike, prevBike)) {
          nextSanitizedChangedFromServer = true;
          bikeConfigRef.current = nextBike;
          setBikeConfig(nextBike);
          engineRef.current?.updateBikeConfig(nextBike);
        }
      }

      if (!nextSanitizedChangedFromServer && !shouldMergeWithActiveCloud) {
        skipNextProgSyncRef.current = true;
        skipNextBikeSyncRef.current = true;
      }
      accountHydratedRef.current = true;
      refreshBetaAndLeaderboard();
      if (joinGateDismissed) {
        void refreshDevPublicState();
      }

      if (cloudUserRef.current) {
        if (isDeveloperAccount(payload.account) && isCloudAdminUser(cloudUserRef.current)) {
          reconcileAdminDevStudioWithCloud(cloudUserRef.current, payload.token);
        }
        if (cloudHydratedUidRef.current === cloudUserRef.current.uid) {
          if (payload.isNewSignup) {
            markLocalPlayerMutation(false);
            const savePayload = buildLocalCloudSavePayload(payload.account, payload.accountBackup);
            savePlayerSaveToFirestore(cloudUserRef.current, savePayload, { force: true })
              .then(() => syncLeaderboardEntryToFirestore(cloudUserRef.current!, payload.account))
              .catch((err) => {
                setCloudSyncStatus(isFirestoreQuotaError(err) ? 'quota' : 'error');
                setCloudSyncMessage(formatCloudSyncError(err, 'Cloud save failed — saved locally.'));
              });
          } else {
            void syncCloudSessionRef.current?.(cloudUserRef.current, { forcePush: true });
          }
        }
      }
    },
    [
      buildLocalCloudSavePayload,
      joinGateDismissed,
      markLocalPlayerMutation,
      reconcileAdminDevStudioWithCloud,
      refreshBetaAndLeaderboard,
      refreshDevPublicState,
    ]
  );

  const syncCloudSession = useCallback(
    (user: CloudUser, options: { isCancelled?: () => boolean; forcePush?: boolean } = {}) => {
      const nextJob = cloudSessionQueueRef.current
        .catch(() => void 0)
        .then(async () => {
          if (options.isCancelled?.() || cloudUserRef.current?.uid !== user.uid) return;
          setCloudRestoreBusy(true);
          setCloudSyncStatus('syncing');
          setCloudSyncMessage('Syncing Google Cloud Save…');
          try {
            await refreshCloudAdminStatus(user);
            const remote = await loadPlayerSaveFromFirestore(user.uid);
            if (options.isCancelled?.() || cloudUserRef.current?.uid !== user.uid) return;
            let devBackupCandidate = null;
            if (!currentAccountRef.current && !remote?.accountBackup && isCloudAdminUser(user)) {
              devBackupCandidate = await loadFullDevStudioBackupFromFirestore(user);
            }
            const backupToRestore =
              remote?.accountBackup ??
              devBackupCandidate?.accounts.find((a) => isDeveloperAccount(a)) ??
              devBackupCandidate?.accounts[0];
            if (!currentAccountRef.current && backupToRestore) {
              try {
                const rRes = await fetch('/api/auth/restore', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    accountBackup: backupToRestore,
                    localProgression: remote?.progression ?? backupToRestore.progression,
                    localBestScore: remote?.bestScore ?? backupToRestore.bestScore,
                    bikeConfig: remote?.bikeConfig ?? backupToRestore.bikeConfig,
                    categoryBuilds: remote?.categoryBuilds ?? backupToRestore.categoryBuilds,
                  }),
                });
                if (rRes.ok && !options.isCancelled?.() && cloudUserRef.current?.uid === user.uid) {
                  const rData = await rRes.json().catch(() => ({}));
                  if (rData?.account && rData?.token) {
                    handleAccountAuthenticated({
                      token: String(rData.token),
                      account: rData.account,
                      accountBackup: rData.accountBackup ?? backupToRestore,
                      betaStatus,
                      isNewSignup: false,
                      rememberOnDevice: true,
                    });
                  }
                }
              } catch {
                // ignore
              }
            }
            if (options.isCancelled?.() || cloudUserRef.current?.uid !== user.uid) return;
            const pendingLocal = loadPendingPlayerCloudSave(user.uid);
            const rawLocalPayload = buildLocalCloudSavePayload();
            const localPayload = pendingLocal
              ? mergePlayerSaveData(pendingLocal.save, rawLocalPayload)
              : rawLocalPayload;
            const merged = remote ? mergePlayerSaveData(localPayload, remote) : localPayload;
            if (remote || pendingLocal) {
              bestScoreRef.current = merged.bestScore;
              setBestScore(merged.bestScore);
              try {
                window.localStorage.setItem(STORAGE_BEST_KEY, String(merged.bestScore));
              } catch {
                // ignore
              }
              skipNextProgSyncRef.current = true;
              progressionRef.current = merged.progression;
              setProgression(merged.progression);
              engineRef.current?.updatePlayerStats(merged.progression.stats);
              try {
                window.localStorage.setItem(
                  STORAGE_PROGRESSION_KEY,
                  JSON.stringify(merged.progression)
                );
              } catch {
                // ignore
              }
              savedBuildsRef.current = merged.savedBuilds;
              setSavedBuilds(merged.savedBuilds);
              try {
                window.localStorage.setItem(
                  STORAGE_SAVED_BUILDS_KEY,
                  JSON.stringify(merged.savedBuilds)
                );
              } catch {
                // ignore
              }
              const savedFrames = saveCustomFrames(merged.customFrames);
              customFramesRef.current = savedFrames;
              setCustomFrames(savedFrames);
              const savedBars = saveCustomHandlebars(merged.customHandlebars);
              customHandlebarsRef.current = savedBars;
              setCustomHandlebars(savedBars);
              settingsRef.current = merged.settings;
              setSettings(merged.settings);
              engineRef.current?.updateSettings(merged.settings);
              try {
                window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(merged.settings));
              } catch {
                // ignore
              }
              categoryBuildsRef.current = merged.categoryBuilds;
              const sanitizedBike = sanitizeConfigWithPublicState(
                merged.bikeConfig,
                merged.progression,
                currentAccountRef.current,
                devPublicStateRef.current
              );
              skipNextBikeSyncRef.current = true;
              bikeConfigRef.current = sanitizedBike;
              setBikeConfig(sanitizedBike);
              engineRef.current?.updateBikeConfig(sanitizedBike);
              try {
                window.localStorage.setItem(STORAGE_BIKE_KEY, JSON.stringify(sanitizedBike));
                window.localStorage.setItem(
                  STORAGE_CATEGORY_BUILDS_KEY,
                  JSON.stringify(merged.categoryBuilds)
                );
              } catch {
                // ignore
              }
            }
            if (currentAccountRef.current && authTokenRef.current) {
              await syncAccountProgressToServer(merged.progression, merged.bestScore);
            }
            cloudHydratedUidRef.current = user.uid;
            setCloudHydratedUid(user.uid);
            await savePlayerSaveToFirestore(user, merged, { force: Boolean(options.forcePush) });
            if (currentAccountRef.current) {
              await syncLeaderboardEntryToFirestore(user, currentAccountRef.current);
            }
            if (
              isDeveloperAccount(currentAccountRef.current) &&
              isCloudAdminUser(user) &&
              authTokenRef.current
            ) {
              await reconcileAdminDevStudioWithCloud(
                user,
                authTokenRef.current,
                Boolean(options.forcePush)
              );
            } else if (!options.isCancelled?.()) {
              setCloudSyncStatus('synced');
              setCloudSyncMessage(
                `Synced with ${user.email || 'Google Cloud'} (${new Date().toLocaleTimeString()})`
              );
            }
          } catch (err) {
            if (!options.isCancelled?.()) {
              cloudHydratedUidRef.current = user.uid;
              setCloudHydratedUid(user.uid);
              if (isFirestoreQuotaError(err)) {
                setCloudSyncStatus('quota');
                setCloudSyncMessage('Cloud quota reached — saved locally.');
              } else {
                setCloudSyncStatus('error');
                setCloudSyncMessage(formatCloudSyncError(err, 'Cloud sync failed — saved locally.'));
              }
            }
          } finally {
            if (!options.isCancelled?.()) setCloudRestoreBusy(false);
          }
        });
      cloudSessionQueueRef.current = nextJob;
      return nextJob;
    },
    [
      betaStatus,
      buildLocalCloudSavePayload,
      handleAccountAuthenticated,
      reconcileAdminDevStudioWithCloud,
      syncAccountProgressToServer,
    ]
  );

  useEffect(() => {
    syncCloudSessionRef.current = syncCloudSession;
  }, [syncCloudSession]);

  useEffect(() => {
    let activeCleanup: (() => void) | null = null;
    const unsub = subscribeCloudAuth((user) => {
      activeCleanup?.();
      activeCleanup = null;
      const prevUid = cloudUserRef.current?.uid ?? null;
      cloudUserRef.current = user;
      setCloudUser(user);
      if (!user) {
        cloudHydratedUidRef.current = null;
        setCloudHydratedUid(null);
        lastReconciledDevCloudRef.current = null;
        setCloudRestoreBusy(false);
        setCloudSyncStatus('idle');
        setCloudSyncMessage(null);
        return;
      }
      if (prevUid && prevUid !== user.uid) {
        cloudHydratedUidRef.current = null;
        setCloudHydratedUid(null);
        lastReconciledDevCloudRef.current = null;
      }
      let cancelled = false;
      activeCleanup = () => {
        cancelled = true;
      };
      syncCloudSession(user, { isCancelled: () => cancelled });
    });
    return () => {
      activeCleanup?.();
      unsub();
    };
  }, [syncCloudSession]);

  const handleConnectGoogleCloud = useCallback(
    async (opts?: { forcePopup?: boolean; requireAdminEmail?: boolean }) => {
      if (!isFirebaseConfigured()) {
        setCloudSyncStatus('idle');
        setCloudSyncMessage('Firestore is disabled — local saving is active.');
        return;
      }
      const current = cloudUserRef.current;
      const shouldOpenPopup =
        Boolean(opts?.forcePopup) ||
        !current ||
        (Boolean(opts?.requireAdminEmail) && !isCloudAdminUser(current));
      setCloudRestoreBusy(true);
      try {
        const targetUser = shouldOpenPopup ? await signInWithGooglePopup() : current!;
        cloudUserRef.current = targetUser;
        setCloudUser(targetUser);
        await refreshCloudAdminStatus(targetUser);
        if (opts?.requireAdminEmail && !isCloudAdminUser(targetUser)) {
          const expectedAdmin = getCloudAdminEmail();
          setCloudSyncStatus('error');
          setCloudSyncMessage(
            expectedAdmin
              ? `Signed in as ${targetUser.email || 'another account'} — sign in with ${expectedAdmin} to sync Dev Studio.`
              : `Signed in as ${targetUser.email || 'another account'} — this Google account is not registered as a Cloud Admin on this project.`
          );
          return;
        }
        await syncCloudSession(targetUser, { forcePush: true });
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          setCloudSyncStatus('quota');
          setCloudSyncMessage('Firestore daily quota reached.');
        } else {
          setCloudSyncStatus('error');
          setCloudSyncMessage(formatCloudSyncError(err, 'Google Sign-In did not complete.'));
        }
      } finally {
        setCloudRestoreBusy(false);
      }
    },
    [syncCloudSession]
  );

  const refreshActiveAccountFromServer = useCallback(async () => {
    const token = authTokenRef.current;
    if (!token) {
      refreshBetaAndLeaderboard();
      return;
    }
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        if (errData?.banned) {
          forceAccountSignOutRef.current?.(
            typeof errData?.error === 'string'
              ? errData.error
              : `Account banned${errData?.bannedReason ? `: ${errData.bannedReason}` : '.'}`,
            true
          );
          return;
        }
      }
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (!data?.account) return;
      handleAccountAuthenticated({
        token: String(data.token || token),
        account: data.account,
        accountBackup: data.accountBackup,
        betaStatus: data.betaStatus ?? betaStatus,
        isNewSignup: false,
        rememberOnDevice: true,
      });
    } catch {
      // ignore
    }
  }, [handleAccountAuthenticated, refreshBetaAndLeaderboard, betaStatus]);

  useEffect(() => {
    refreshActiveAccountFromServerRef.current = refreshActiveAccountFromServer;
  }, [refreshActiveAccountFromServer]);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      const savedSession = loadActiveDeviceSession();
      const legacyToken = (() => {
        try {
          return window.localStorage.getItem(STORAGE_SESSION_TOKEN_KEY);
        } catch {
          return null;
        }
      })();
      if (savedSession && !savedSession.autoLogin) return;
      const tokenToTry = savedSession?.token || legacyToken;
      if (tokenToTry) {
        try {
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${tokenToTry}` },
          });
          if (res.status === 403) {
            const errData = await res.json().catch(() => ({}));
            if (errData?.banned) {
              if (!active) return;
              forceAccountSignOutRef.current?.(
                typeof errData?.error === 'string'
                  ? errData.error
                  : `Account banned${errData?.bannedReason ? `: ${errData.bannedReason}` : '.'}`,
                true
              );
              return;
            }
          }
          if (res.ok) {
            const data = await res.json();
            if (!active || !data?.account) return;
            handleAccountAuthenticated({
              token: String(data.token || tokenToTry),
              account: data.account,
              accountBackup: data.accountBackup ?? savedSession?.accountBackup,
              betaStatus: data.betaStatus ?? betaStatus,
              isNewSignup: false,
              rememberOnDevice: true,
            });
            return;
          }
        } catch {
          return;
        }
      }
      if (savedSession?.accountBackup) {
        try {
          const restoreRes = await fetch('/api/auth/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              accountBackup: savedSession.accountBackup,
              localProgression: savedSession.account.progression,
              localBestScore: savedSession.account.bestScore,
              bikeConfig: savedSession.account.bikeConfig ?? bikeConfigRef.current,
              categoryBuilds: savedSession.account.categoryBuilds ?? categoryBuildsRef.current,
            }),
          });
          if (restoreRes.status === 403) {
            const errData = await restoreRes.json().catch(() => ({}));
            if (errData?.banned && active) {
              forceAccountSignOutRef.current?.(
                typeof errData?.error === 'string'
                  ? errData.error
                  : `Account banned${errData?.bannedReason ? `: ${errData.bannedReason}` : '.'}`,
                true
              );
              return;
            }
          }
          if (restoreRes.ok) {
            const data = await restoreRes.json().catch(() => ({}));
            if (!active || !data?.account) return;
            handleAccountAuthenticated({
              token: String(data.token),
              account: data.account,
              accountBackup: data.accountBackup ?? savedSession.accountBackup,
              betaStatus: data.betaStatus ?? betaStatus,
              isNewSignup: false,
              rememberOnDevice: true,
            });
            return;
          }
        } catch {
          // ignore
        }
      } else if (!savedSession && legacyToken) {
        try {
          window.localStorage.removeItem(STORAGE_SESSION_TOKEN_KEY);
        } catch {
          // ignore
        }
      }
    };
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const forceAccountSignOut = useCallback(
    (noticeMsg: string | null, clearAutoLogin = true) => {
      if (!noticeMsg && cloudUserRef.current && cloudHydratedUidRef.current === cloudUserRef.current.uid) {
        flushCloudPlayerSaveRef.current(false);
      }
      accountHydratedRef.current = false;
      authTokenRef.current = null;
      currentAccountRef.current = null;
      setCurrentAccount(null);
      setDevStudioState(null);
      setDevSecondCode('');
      setMenuModal('none');
      setDragQueueOpen(false);
      setAuthNoticeBanner(noticeMsg);
      if (clearAutoLogin) markDeviceSessionSignedOut();
      mpClientRef.current?.setAuthToken(null);
      mpClientRef.current?.leaveDragSprintQueue();
      if (activeMpRoomRef.current) {
        mpClientRef.current?.leaveMultiplayerRoom();
        activeMpRoomRef.current = null;
        setActiveMpRoom(null);
        setMpChatMessages([]);
      }
      engineRef.current?.setMultiplayerActive(false);
      setMpBusy(false);
      setMpError(null);
      engineRef.current?.setCustomizing(false);
      engineRef.current?.setPhase('title');
      document.body.dataset.state = 'title';
      setPhase('title');
      setJoinSyncError(null);
      setJoinSyncPhase(isAutostartRef.current ? 'ready' : 'pending');
      setJoinGateDismissed(isAutostartRef.current);
      refreshBetaAndLeaderboard();
      void refreshDevPublicState();
    },
    [refreshBetaAndLeaderboard, refreshDevPublicState]
  );

  useEffect(() => {
    forceAccountSignOutRef.current = forceAccountSignOut;
  }, [forceAccountSignOut]);

  const handleSignOut = useCallback(() => {
    forceAccountSignOut(null, true);
  }, [forceAccountSignOut]);

  const isDevUser = isDeveloperAccount(currentAccount);
  const montageStudioAvail = isCatalogItemAvailableForUser(
    devPublicState.availability,
    'feature:montage-studio',
    isDevUser,
    true
  );
  const multiplayerAvail = isCatalogItemAvailableForUser(
    devPublicState.availability,
    'feature:multiplayer',
    isDevUser,
    true
  );

  useEffect(() => {
    if (multiplayerAvail) return;
    if (menuModal === 'multiplayer') {
      setMenuModal('none');
      setMpBusy(false);
      setMpError(null);
    }
    if (activeMpRoomRef.current) {
      handleReturnToMenu();
    }
  }, [multiplayerAvail, menuModal, handleReturnToMenu]);

  return (
    <main ref={mainRef} className="relative w-full h-full overflow-hidden bg-stone-950">
      <div ref={canvasMountRef} data-testid="game-viewport" className="fixed inset-0 w-full h-full" />

      {isDevUser && (
        <span
          ref={devFpsRef}
          data-testid="dev-fps-counter"
          aria-hidden="true"
          className="fixed top-1.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none select-none font-mono text-[11px] font-bold leading-none text-red-500 drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]"
        >
          {lastDevFpsRef.current !== null ? `${lastDevFpsRef.current} FPS` : '-- FPS'}
        </span>
      )}

      {phase === 'title' &&
        menuModal === 'none' &&
        !requiresAccountGate &&
        !requiresJoinDownloadGate && (
          <TitleMenu
          bikeConfig={bikeConfig}
          mapId={settings.mapId}
          bestScore={bestScore}
          progression={progression}
          activePlayers={activePlayers}
          account={currentAccount}
          betaStatus={betaStatus}
          devPublicState={devPublicState}
          isFullscreen={isFullscreen}
          wallpaperId={settings.wallpaperId}
          onSelectMap={(mapId) => handleSettingsChange({ ...settings, mapId })}
          onPlay={handlePlay}
          onOpenMultiplayer={multiplayerAvail ? handleOpenMultiplayer : undefined}
          onOpenCustomize={handleOpenCustomize}
          onOpenStats={() => {
            refreshBetaAndLeaderboard();
            setMenuModal('stats');
          }}
          onOpenSettings={() => setMenuModal('settings')}
          onOpenFrameBuilder={() => {
            frameBuilderOriginRef.current = 'none';
            setFrameBuilderInitialPart('frame');
            setMenuModal('framebuilder');
          }}
          onOpenHandlebarBuilder={() => {
            frameBuilderOriginRef.current = 'none';
            setMenuModal('handlebarbuilder');
          }}
          onOpenDevStudio={() => {
            if (isDeveloperAccount(currentAccount)) setMenuModal('dev-code');
          }}
          onOpenVersionNews={() => setMenuModal('dev-news')}
          onSignOut={handleSignOut}
          onToggleFullscreen={handleToggleFullscreen}
          onQuitToPortrait={handleQuitToPortrait}
        />
      )}

      {phase === 'title' && menuModal === 'multiplayer' && multiplayerAvail && (
        <MultiplayerModal
          rooms={mpRooms}
          defaultHostName={currentAccount?.username || 'Rider'}
          connected={wsConnected}
          busy={mpBusy}
          errorMessage={mpError}
          onRefreshRooms={() => {
            void mpClientRef.current?.requestRoomsList();
          }}
          onHostRoom={({ name, minPlayers, maxPlayers, isPrivate, password }) => {
            if (!mpClientRef.current) return;
            setMpBusy(true);
            setMpError(null);
            const { playerName, appearance } = buildLocalMultiplayerPayload();
            void mpClientRef.current.createMultiplayerRoom({
              name,
              minPlayers,
              maxPlayers,
              isPrivate,
              password,
              playerName,
              appearance,
            });
          }}
          onJoinRoom={(roomId, password) => {
            if (!mpClientRef.current) return;
            setMpBusy(true);
            setMpError(null);
            const { playerName, appearance } = buildLocalMultiplayerPayload();
            void mpClientRef.current.joinMultiplayerRoom({
              roomId,
              password,
              playerName,
              appearance,
            });
          }}
          onQuickJoin={() => {
            if (!mpClientRef.current) return;
            setMpBusy(true);
            setMpError(null);
            const { playerName, appearance } = buildLocalMultiplayerPayload();
            void mpClientRef.current.quickJoinMultiplayerRoom({
              playerName,
              appearance,
            });
          }}
          onClearError={() => setMpError(null)}
          onClose={() => {
            setMpBusy(false);
            setMpError(null);
            setMenuModal('none');
          }}
        />
      )}

      {phase === 'title' && menuModal === 'customize' && (
        <BikeCustomizerModal
          config={bikeConfig}
          savedBuilds={savedBuilds}
          activeSavedBuildId={activeSavedBuildId}
          raceMtbOnly={settings.mapId === 'philippines-race'}
          dragFixieOnly={settings.mapId === 'drag-sprint'}
          camMode={customizerCamMode}
          montageOpen={montageOpen}
          montageShooting={montagePreviewing || montageRecording}
          activeCogIndex={activeCogIndex}
          targetCogIndex={targetCogIndex}
          standSpinning={standSpinning}
          onChange={handleBikeChange}
          onPreviewConfig={(previewCfg) => {
            setPreviewBikeConfig(previewCfg);
            engineRef.current?.updateBikeConfig(previewCfg ?? bikeConfigRef.current);
          }}
          onSwitchCategory={handleSwitchCategory}
          onTabChange={(tab) => {
            engineRef.current?.setCustomizerRiderVisible(tab === 'character');
          }}
          onSaveBuild={handleSaveBikeBuild}
          onLoadBuild={handleLoadBikeBuild}
          onUpdateSavedBuild={handleUpdateSavedBuild}
          onRenameSavedBuild={handleRenameSavedBuild}
          onDeleteSavedBuild={handleDeleteSavedBuild}
          onImportBuild={handleImportBikeBuild}
          onSetCogIndex={handleSetCogIndex}
          onToggleStandSpin={handleToggleStandSpin}
          onChangeCamMode={handleCustomizerCamModeChange}
          onToggleMontage={montageStudioAvail ? handleToggleMontage : undefined}
          followBike={freecamFollowBike}
          onToggleFollowBike={handleToggleFreecamFollowBike}
          freecamSpeed={settings.freecamSpeed}
          onFreecamSpeedChange={handleFreecamSpeedChange}
          onFreecamKey={handleFreecamKey}
          onFreecamZoomStep={handleFreecamZoomStep}
          onResetFreecam={handleResetWorkshopFreecam}
          customFrames={customFrames}
          customHandlebars={customHandlebars}
          onRegisterCustomHubBlob={(id, blob) => engineRef.current?.setCustomHubSoundBlob(id, blob)}
          onPreviewHubSound={(speedKmh) => engineRef.current?.previewHubSound(speedKmh)}
          onStopHubSoundPreview={() => engineRef.current?.stopHubSoundPreview()}
          devPublicState={devPublicState}
          isDevUser={isDevUser}
          cashBalance={progression.cash}
          ownedItems={progression.ownedItems}
          onPurchaseItem={handlePurchaseCatalogItem}
          onClose={handleCloseCustomize}
          onPlay={handlePlay}
        />
      )}

      {menuModal === 'framebuilder' && (
        <FrameBuilderModal
          bikeConfig={bikeConfig}
          customFrames={customFrames}
          activeCustomFrameId={bikeConfig.customFrameId}
          initialPart={frameBuilderInitialPart}
          onSaveFrames={(next) => {
            const saved = saveCustomFrames(next);
            customFramesRef.current = saved;
            setCustomFrames(saved);
            engineRef.current?.updateBikeConfig(bikeConfig);
            markLocalPlayerMutation(false);
            flushCloudPlayerSave(true);
          }}
          onSelectCustomFrame={(frameId) => {
            const nextConfig =
              bikeConfig.category === 'mtb'
                ? { ...bikeConfig, customFrameId: frameId }
                : { ...bikeConfig, frameset: 'custom' as const, customFrameId: frameId };
            handleBikeChange(nextConfig);
          }}
          onUpdateBikeConfig={handleBikeChange}
          onClose={() => {
            engineRef.current?.updateBikeConfig(bikeConfig);
            setMenuModal(frameBuilderOriginRef.current === 'customize' ? 'customize' : 'none');
          }}
        />
      )}

      {menuModal === 'handlebarbuilder' && (
        <HandlebarBuilderModal
          bikeConfig={bikeConfig}
          customHandlebars={customHandlebars}
          activeCustomHandlebarId={bikeConfig.customHandlebarId ?? undefined}
          onSaveHandlebars={(next) => {
            const saved = saveCustomHandlebars(next);
            customHandlebarsRef.current = saved;
            setCustomHandlebars(saved);
            engineRef.current?.updateBikeConfig(bikeConfig);
            markLocalPlayerMutation(false);
            flushCloudPlayerSave(true);
          }}
          onSelectCustomHandlebar={(barId) => {
            const nextConfig =
              bikeConfig.category === 'mtb'
                ? { ...bikeConfig, mtbHandlebar: 'custom' as const, customHandlebarId: barId }
                : { ...bikeConfig, handlebar: 'custom' as const, customHandlebarId: barId };
            handleBikeChange(nextConfig);
          }}
          onUpdateBikeConfig={handleBikeChange}
          onClose={() => {
            engineRef.current?.updateBikeConfig(bikeConfig);
            setMenuModal(frameBuilderOriginRef.current === 'customize' ? 'customize' : 'none');
          }}
        />
      )}

      {phase === 'playing' && (
        <GameHud
          telemetry={telemetry}
          settings={settings}
          isFullscreen={isFullscreen}
          montageOpen={montageOpen}
          montageShooting={montagePreviewing || montageRecording}
          inputRef={inputRef}
          onPause={handlePause}
          onToggleSound={handleToggleSound}
          onToggleFullscreen={handleToggleFullscreen}
          onQuitToPortrait={handleQuitToPortrait}
          onCycleCamera={handleCycleCamera}
          onToggleMontage={montageStudioAvail ? handleToggleMontage : undefined}
          followBike={freecamFollowBike}
          onToggleFollowBike={handleToggleFreecamFollowBike}
          onShiftGear={handleShiftGear}
          onToggleAero={handleToggleAero}
          onTriggerHop={() => engineRef.current?.triggerHop()}
          onDragAction={(side) => engineRef.current?.triggerDragSprintInput(side)}
          onFreecamKey={handleFreecamKey}
          onFreecamZoomStep={handleFreecamZoomStep}
          onFreecamSpeedChange={handleFreecamSpeedChange}
          freecamTilt={freecamTiltVal}
          onFreecamTiltChange={handleFreecamTiltChange}
          replayRecordState={replayRecordState}
          replayRecordElapsedSec={replayRecordElapsedSec}
          replayRecordMaxSec={replayRecordMaxSec}
          onStartClipRecord={handleStartClipRecord}
          onStopClipRecord={handleStopClipRecord}
          replayFinishNotice={replayFinishNotice}
          onDismissReplayFinishNotice={() => setReplayFinishNotice(null)}
          replayActive={replayActive}
          replayPlaying={replayPlaying}
          replayTimeSec={replayTimeSec}
          replayDurationSec={replayDurationSec}
          replayLoop={replayLoop}
          onToggleReplayPlay={handleToggleReplayPlay}
          onScrubReplayTime={handleScrubReplayTime}
          onToggleReplayLoop={handleToggleReplayLoop}
          onExitReplay={handleExitReplay}
        />
      )}

      {phase === 'playing' && activeMpRoom && multiplayerAvail && (
        <MultiplayerChatHud
          room={activeMpRoom}
          messages={mpChatMessages}
          offsetBelowDevFps={isDevUser}
          onSendMessage={(text) => mpClientRef.current?.sendMultiplayerChat(text)}
        />
      )}

      {montageStudioAvail &&
        montageOpen &&
        ((phase === 'title' && menuModal === 'customize' && customizerCamMode === 'freecam') ||
          (phase === 'playing' && settings.cameraPreset === 'freecam')) && (
          <MontageStudio
            keyframes={montageKeyframes}
            totalDurationSec={montageTotalDurationSec}
            playheadSec={montagePlayheadSec}
            selectedKeyframeId={montageSelectedKfId}
            riderHidden={montageRiderHidden}
            canHideRider={phase === 'playing'}
            portraitMode={montagePortrait}
            portraitResolution={montagePortraitResolution}
            freecamDof={freecamDofVal}
            followBike={freecamFollowBike}
            isPreviewing={montagePreviewing}
            previewTimeSec={montagePreviewTime}
            isRecording={montageRecording}
            recordProgress01={montageRecordProgress}
            recordTimeSec={montageRecordTime}
            recordTotalSec={montageRecordTotal}
            lastExport={montageLastExport}
            errorMessage={montageError}
            onTogglePortrait={() => setMontagePortrait((p) => !p)}
            onPortraitResolutionChange={setMontagePortraitResolution}
            onFreecamDofChange={handleFreecamDofChange}
            onToggleFollowBike={handleToggleFreecamFollowBike}
            onToggleRiderHidden={handleToggleMontageRider}
            onTotalDurationChange={handleTotalMontageDurationChange}
            onScrubTime={handleScrubMontageTime}
            onSelectKeyframe={(id) => setMontageSelectedKfId(id)}
            onAddKeyframe={handleAddMontageKeyframe}
            onUpdateKeyframePose={handleUpdateMontageKeyframePose}
            onUpdateKeyframeConfig={handleUpdateMontageKeyframeConfig}
            onDeleteKeyframe={handleDeleteMontageKeyframe}
            onJumpToKeyframe={handleJumpToMontageKeyframe}
            onClearKeyframes={handleClearMontageKeyframes}
            onTogglePreview={handleToggleMontagePreview}
            onStartRecord={handleStartMontageRecord}
            onCancelRecord={handleCancelMontageRecord}
            onCapturePhoto={handleCapturePhoto}
            onDismissExport={handleDismissMontageExport}
            onClose={closeMontageStudio}
            replayActive={replayActive}
            replayTimeSec={replayTimeSec}
            replayDurationSec={replayDurationSec}
            replayTrimStartSec={replayTrimStartSec}
            replayTrimEndSec={replayTrimEndSec}
            onReplayTrimChange={handleReplayTrimChange}
            onMatchDurationToReplayTrim={handleMatchDurationToReplayTrim}
          />
        )}

      {phase === 'loading' && (
        <MapLoadingScreen
          mapId={settings.mapId}
          progress01={loadingProgress01}
          status={loadingStatus}
          errorMessage={loadingError}
          wallpaperId={settings.wallpaperId}
          devPublicState={devPublicState}
          onRetry={handlePlay}
          onCancelToMenu={handleReturnToMenu}
        />
      )}

      {!startupReady && phase !== 'loading' && (
        <StartupLoadingScreen
          engineReady={engineReady}
          bikeSnapshot={bikeAssetSnapshot}
          progress01={
            bikeAssetSnapshot.ready && engineReady && startupMinElapsed
              ? 1
              : Math.min(0.96, (engineReady ? 0.25 : 0.08) + bikeAssetSnapshot.progress01 * 0.7)
          }
          statusText={
            !engineReady
              ? 'Initializing 3D Workshop…'
              : !bikeAssetSnapshot.ready
              ? bikeAssetSnapshot.pendingLabel
              : 'Preparing Garage…'
          }
          errorMessage={
            engineInitError ??
            bikeLoadError ??
            (bikeAssetSnapshot.hasFailedItems ? bikeAssetSnapshot.failedMessage : null)
          }
          wallpaperId={settings.wallpaperId}
          devPublicState={devPublicState}
          onRetry={() => {
            if (engineInitError) {
              window.location.reload();
              return;
            }
            clearDevImportedPartLoadErrors();
            setDismissedFailedMeshKey(null);
            setBikeLoadError(null);
            setBikeLoadRetryNonce((n) => n + 1);
          }}
        />
      )}

      {startupReady &&
        phase !== 'loading' &&
        ((!bikeAssetSnapshot.ready &&
          !(bikeAssetSnapshot.hasFailedItems && dismissedFailedMeshKey === activeAssetConfigKey)) ||
          characterSwitchLoading !== null) && (
          <BikeLoadingScreen
            snapshot={bikeAssetSnapshot}
            characterSwitch={
              characterSwitchLoading
                ? {
                    variantId: characterSwitchLoading.variantId,
                    progress01: characterSwitchLoading.progress01,
                    loaded: Boolean(getCachedJayJoGlb(characterSwitchLoading.variantId)),
                    statusText: getCachedJayJoGlb(characterSwitchLoading.variantId)
                      ? `Equipping ${getCharacterVariantOption(characterSwitchLoading.variantId).name}…`
                      : bikeAssetSnapshot.characterStatus,
                  }
                : null
            }
            errorMessage={
              bikeLoadError ??
              (bikeAssetSnapshot.hasFailedItems ? bikeAssetSnapshot.failedMessage : null)
            }
            wallpaperId={settings.wallpaperId}
            devPublicState={devPublicState}
            onRetry={() => {
              clearDevImportedPartLoadErrors();
              setDismissedFailedMeshKey(null);
              setBikeLoadError(null);
              setBikeLoadRetryNonce((n) => n + 1);
              setCharacterSwitchLoading((prev) =>
                prev
                  ? { ...prev, startedAtMs: Date.now(), minElapsed: false, progress01: 0.06 }
                  : null
              );
            }}
            onDismissError={
              bikeAssetSnapshot.hasFailedItems
                ? () => {
                    setBikeLoadError(null);
                    setDismissedFailedMeshKey(activeAssetConfigKey);
                  }
                : undefined
            }
          />
        )}

      {phase === 'paused' && menuModal === 'none' && (
        <PauseModal
          mapId={settings.mapId}
          isMultiplayer={Boolean(activeMpRoom)}
          multiplayerRoomName={activeMpRoom?.name}
          replayClipDurationSec={replayClipDurationSec}
          onReplayClipDurationChange={(sec) =>
            setReplayClipDurationSec(clampGameplayClipDuration(sec))
          }
          replayRecordState={replayRecordState}
          replayRecordElapsedSec={replayRecordElapsedSec}
          recordedClip={recordedClip}
          replayActive={replayActive}
          montageAvailable={montageStudioAvail}
          onArmClipRecord={handleArmClipRecord}
          onDisarmClipRecord={handleDisarmClipRecord}
          onStopClipRecord={handleStopClipRecord}
          onPlayReplayFreecam={handlePlayReplayFreecam}
          onPlayReplayMontage={handlePlayReplayMontage}
          onExitReplay={handleExitReplay}
          onClearRecordedClip={handleClearRecordedClip}
          onResume={handleResume}
          onRestart={handlePlay}
          onOpenSettings={() => setMenuModal('settings')}
          onReturnToMenu={handleReturnToMenu}
          onQuitToPortrait={handleQuitToPortrait}
        />
      )}

      {!requiresJoinDownloadGate &&
        localSyncProgress?.stage === 'downloading' &&
        localSyncProgress.totalItems > 0 && (
          <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,380px)] px-4 py-2.5 rounded-xl bg-stone-950/95 border border-amber-400/50 shadow-2xl space-y-1.5 pointer-events-none"
        >
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-stone-100 truncate">
              {localSyncProgress.message || 'Downloading bike meshes to device…'}
            </span>
            <span className="font-mono-num text-amber-400 font-bold shrink-0">
              {localSyncProgress.completedItems}/{localSyncProgress.totalItems}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-stone-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-200"
              style={{
                width: `${Math.max(
                  6,
                  Math.min(
                    100,
                    Math.round(
                      (localSyncProgress.completedItems /
                        Math.max(1, localSyncProgress.totalItems)) *
                        100
                    )
                  )
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {menuModal === 'settings' && (
        <SettingsModal
          settings={settings}
          isMultiplayer={Boolean(activeMpRoom)}
          onChange={handleSettingsChange}
          onResetFirstPersonLook={handleResetFirstPersonLook}
          devPublicState={devPublicState}
          account={currentAccount}
          localSyncProgress={localSyncProgress}
          onSyncCloudAssets={async () => {
            await refreshDevPublicState({ bypassCooldown: true });
          }}
          onRedownloadCloudAssets={handleRedownloadCloudAssets}
          onClearLocalAssetCache={handleClearLocalAssetCache}
          onClose={() => {
            setMenuModal('none');
            if (
              phase === 'paused' &&
              engineRef.current &&
              engineRef.current.getLoadedMapId() !== settingsRef.current.mapId
            ) {
              handlePlay();
            }
          }}
        />
      )}

      {menuModal === 'stats' && (
        <StatsModal
          progression={progression}
          account={currentAccount}
          betaStatus={betaStatus}
          dsLeaderboard={dsLeaderboard}
          onAllocateSkill={handleAllocateSkill}
          onRespecSkills={handleRespecSkills}
          onClose={() => setMenuModal('none')}
        />
      )}

      {phase === 'gameover' && summary && menuModal === 'none' && (
        <GameOverModal
          summary={summary}
          onRetry={handlePlay}
          onOpenStats={() => {
            refreshBetaAndLeaderboard();
            setMenuModal('stats');
          }}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {dragQueueOpen && (
        <DragSprintQueueModal
          activePlayers={activePlayers}
          waitingInQueue={waitingInQueue}
          wsConnected={wsConnected}
          elapsedQueueSec={dragQueueElapsedSec}
          playerUsername={currentAccount?.username}
          playerBetaSlot={currentAccount?.betaSlot}
          dsWins={progression.dsWins ?? 0}
          dsLosses={progression.dsLosses ?? 0}
          onRaceBotNow={handleRaceBotNow}
          onCancel={handleCancelDragQueue}
        />
      )}

      {requiresAccountGate && (
        <AccountAuthModal
          betaStatus={betaStatus}
          initialUsername={lastUsername}
          statusBanner={authNoticeBanner}
          onAuthenticated={handleAccountAuthenticated}
        />
      )}

      {menuModal === 'dev-code' && isDeveloperAccount(currentAccount) && (
        <DevSecondCodeModal
          authToken={authTokenRef.current}
          onVerified={({ secondCode, studioState, publicState }) => {
            setDevSecondCode(secondCode);
            devStudioStateRef.current = studioState;
            setDevStudioState(studioState);
            syncPublicDevState(publicState);
            setMenuModal('dev-studio');
          }}
          onClose={() => setMenuModal('none')}
        />
      )}

      {menuModal === 'dev-studio' && isDeveloperAccount(currentAccount) && devStudioState && (
        <DeveloperStudioModal
          authToken={authTokenRef.current}
          secondCode={devSecondCode}
          initialStudioState={devStudioState}
          onStudioStateSync={(studioState, publicState) => {
            devStudioStateRef.current = studioState;
            setDevStudioState(studioState);
            syncPublicDevState(publicState);
          }}
          cloudConfigured={isFirebaseConfigured()}
          cloudAdminConnected={isCloudAdminUser(cloudUser)}
          cloudUserEmail={cloudUser?.email ?? null}
          cloudSyncStatus={cloudSyncStatus}
          cloudSyncMessage={cloudSyncMessage}
          onConnectGoogleCloud={
            isFirebaseConfigured()
              ? () => void handleConnectGoogleCloud({ requireAdminEmail: true })
              : undefined
          }
          onForceCloudSync={() => {
            const latest = devStudioStateRef.current;
            if (latest) enqueueDevStudioCloudSync(latest, true);
          }}
          maintenanceState={maintenanceState}
          onMaintenanceStateChange={(next) => {
            void applyIncomingMaintenanceState(next);
          }}
          onWipeCloudMeshes={async () => {
            const user = cloudUserRef.current;
            if (!user || !isCloudAdminUser(user)) return null;
            return wipeUploadedMeshesInFirestore(user);
          }}
          onClearLocalCache={handleClearLocalAssetCache}
          onPlayersChanged={() => {
            refreshBetaAndLeaderboard();
          }}
          onFlushActiveAccount={() =>
            syncAccountProgressToServer(progressionRef.current, bestScore)
          }
          onAccountDataRestored={(payload) => {
            if (payload?.account) {
              handleAccountAuthenticated({
                token: authTokenRef.current || '',
                account: payload.account,
                accountBackup: payload.accountBackup,
                betaStatus,
                isNewSignup: false,
                rememberOnDevice: true,
              });
            } else {
              refreshActiveAccountFromServer();
            }
          }}
          onAdminSelfUpdated={(updatedAcct) => {
            if (currentAccountRef.current?.id === updatedAcct.id) {
              const nextProg = normalizePlayerProgression(updatedAcct.progression);
              currentAccountRef.current = updatedAcct;
              setCurrentAccount(updatedAcct);
              skipNextProgSyncRef.current = true;
              progressionRef.current = nextProg;
              setProgression(nextProg);
              engineRef.current?.updatePlayerStats(nextProg.stats);
              try {
                window.localStorage.setItem(STORAGE_PROGRESSION_KEY, JSON.stringify(nextProg));
              } catch {
                // ignore
              }
              if (authTokenRef.current) {
                saveActiveDeviceSession({
                  token: authTokenRef.current,
                  account: updatedAcct,
                  rememberOnDevice: true,
                });
              }
              markLocalPlayerMutation(false);
              flushCloudPlayerSaveRef.current(true);
            }
          }}
          onTriggerGlobalGameUpdate={(minLoadingMs, publicState) => {
            triggerGlobalDevUpdateOverlay(minLoadingMs, publicState);
          }}
          onClose={() => setMenuModal('none')}
        />
      )}

      {menuModal === 'dev-news' && (
        <DevChangelogModal
          versionState={devPublicState.versionState}
          onClose={() => setMenuModal('none')}
        />
      )}

      {devUpdateOverlay && (
        <DevUpdateLoadingScreen
          untilMs={devUpdateOverlay.untilMs}
          totalDurationMs={devUpdateOverlay.totalDurationMs}
          currentVersion={devPublicState.versionState.currentVersion}
          wallpaperId={settings.wallpaperId}
          devPublicState={devPublicState}
        />
      )}

      {shouldShowMaintenanceOverlay(maintenanceState, isDeveloperAccount(currentAccount)) && (
        <MaintenanceWaitingScreen
          state={maintenanceState}
          onCountdownFinished={() => {
            setMaintenanceState((prev) =>
              prev.active && prev.phase === 'countdown'
                ? { ...prev, active: false, phase: 'waiting', countdownEndsAt: null }
                : prev
            );
            void refreshDevPublicState();
          }}
        />
      )}

      {requiresJoinDownloadGate && (
        <JoinAssetDownloadModal
          phase={joinSyncPhase}
          mode={joinSyncMode}
          cloudSyncState={joinCloudSyncState}
          cloudSyncLabel={joinCloudSyncLabel}
          progress={localSyncProgress}
          cacheStats={joinCacheStats}
          errorMessage={joinSyncError}
          wallpaperId={settings.wallpaperId}
          devPublicState={devPublicState}
          onRetry={() => {
            void runJoinAssetDownload(joinSyncMode);
          }}
          onContinueOffline={() => {
            setJoinSyncError(null);
            setJoinSyncPhase('ready');
            setJoinGateDismissed(true);
          }}
          onEnterGame={() => {
            setJoinGateDismissed(true);
          }}
        />
      )}

      {!devNoticeDismissed &&
        !devUpdateOverlay &&
        !shouldShowMaintenanceOverlay(maintenanceState, isDeveloperAccount(currentAccount)) && (
          <DevNoticeModal
            wallpaperId={settings.wallpaperId}
            devPublicState={devPublicState}
            onContinue={() => {
              markDevNoticeAcknowledged();
              setDevNoticeDismissed(true);
            }}
          />
        )}

      {showPortraitOverlay && <PortraitOverlay />}
    </main>
  );
}
