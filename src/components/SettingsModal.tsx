import React, { useEffect, useState } from 'react';
import {
  formatLocalBytes,
  getLocalAssetCacheStats,
  type LocalAssetCacheStats,
  type LocalAssetSyncProgress,
} from '../game/localAssetCache';
import {
  TIME_PRESETS,
  WEATHER_OPTIONS,
  formatTimeClock,
  isNightLightsActive,
} from '../game/environmentMath';
import {
  CHEST_MOUNT_FOV_MAX,
  CHEST_MOUNT_FOV_MIN,
  SHADOW_DISTANCE_DEFAULT,
  SHADOW_DISTANCE_MAX,
  SHADOW_DISTANCE_MIN,
} from '../game/rideMath';
import {
  CameraPreset,
  ControlScheme,
  DEFAULT_SETTINGS,
  GameSettings,
  Lcg3LodMode,
  MAPS,
  ParticlesQualityLevel,
  QualityLevel,
  ShadowQualityLevel,
  SpeedUnit,
  isPayingMap,
  isRaceMap,
} from '../game/types';
import {
  MAX_MP_LOD_DISTANCE_M,
  MIN_MP_LOD_DISTANCE_M,
  clampMultiplayerLodDistanceM,
} from '../game/multiplayerTypes';
import { FreecamSpeedControl } from './FreecamSpeedControl';
import { getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';
import type { PlayerAccountPublic } from '../game/accountTypes';
import {
  isCatalogItemAvailableForUser,
  isDeveloperAccount,
} from '../game/devStudioMath';
import {
  isHudLayoutModified,
  loadHudLayoutFromStorage,
  saveHudLayoutToStorage,
} from '../game/hudLayout';
import { HudLayoutEditorModal } from './HudLayoutEditorModal';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetFirstPersonLook?: () => void;
  devPublicState?: DevPublicState | null;
  account?: PlayerAccountPublic | null;
  isMultiplayer?: boolean;
  localSyncProgress?: LocalAssetSyncProgress | null;
  onSyncCloudAssets?: () => Promise<void> | void;
  onRedownloadCloudAssets?: () => Promise<void> | void;
  onClearLocalAssetCache?: () => Promise<void> | void;
  onClose: () => void;
}

type SettingsTabId = 'camera' | 'graphics' | 'world' | 'controls' | 'assists' | 'storage';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'camera', label: 'Camera' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'world', label: 'World' },
  { id: 'controls', label: 'Controls' },
  { id: 'assists', label: 'Assists' },
  { id: 'storage', label: 'Storage' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onResetFirstPersonLook,
  devPublicState,
  account,
  isMultiplayer = false,
  localSyncProgress = null,
  onSyncCloudAssets,
  onRedownloadCloudAssets,
  onClearLocalAssetCache,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('camera');
  const [cacheStats, setCacheStats] = useState<LocalAssetCacheStats | null>(null);
  const [storageBusy, setStorageBusy] = useState(false);
  const [hudEditorOpen, setHudEditorOpen] = useState(false);

  const refreshCacheStats = async () => {
    const next = await getLocalAssetCacheStats();
    setCacheStats(next);
  };

  useEffect(() => {
    if (activeTab === 'storage') {
      void refreshCacheStats();
    }
  }, [activeTab, localSyncProgress?.stage, localSyncProgress?.completedItems]);
  const fov = settings.cameraFov ?? DEFAULT_SETTINGS.cameraFov;
  const fpvFov = settings.firstPersonFov ?? DEFAULT_SETTINGS.firstPersonFov;
  const chestFov = settings.chestMountFov ?? DEFAULT_SETTINGS.chestMountFov;
  const isFirstPerson = settings.cameraPreset === 'firstperson';
  const isChestMount = settings.cameraPreset === 'chest';
  const dist = settings.cameraDistance ?? DEFAULT_SETTINGS.cameraDistance;
  const height = settings.cameraHeight ?? DEFAULT_SETTINGS.cameraHeight;
  const [bgArtwork] = React.useState(() => getRandomArtwork(devPublicState?.customArtworks));
  const isDevUser = isDeveloperAccount(account ?? null);
  const visibleMaps = MAPS.filter((m) =>
    isCatalogItemAvailableForUser(
      devPublicState?.availability,
      `feature:map-${m.id}`,
      isDevUser,
      true
    )
  );

  const shadowQuality: ShadowQualityLevel =
    settings.shadowQuality ?? (settings.shadowsEnabled ? 'medium' : 'off');
  const shadowsOn = shadowQuality !== 'off';
  const cityFxOn = settings.cityGraphicsEnabled ?? DEFAULT_SETTINGS.cityGraphicsEnabled ?? false;
  const renderScale = settings.renderScale ?? DEFAULT_SETTINGS.renderScale ?? 1.0;
  const anisotropyLevel = settings.anisotropyLevel ?? DEFAULT_SETTINGS.anisotropyLevel ?? 4;
  const particlesQuality: ParticlesQualityLevel =
    settings.particlesQuality ?? DEFAULT_SETTINGS.particlesQuality ?? 'high';
  const cloudsEnabled = settings.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled ?? true;
  const bloomEnabled = settings.bloomEnabled ?? DEFAULT_SETTINGS.bloomEnabled ?? true;
  const bloomStrength = settings.bloomStrength ?? DEFAULT_SETTINGS.bloomStrength ?? 0.35;
  const sunraysEnabled = settings.sunraysEnabled ?? DEFAULT_SETTINGS.sunraysEnabled ?? true;
  const dofEnabled = settings.dofEnabled ?? DEFAULT_SETTINGS.dofEnabled ?? true;
  const reflectionsEnabled =
    settings.reflectionsEnabled ?? DEFAULT_SETTINGS.reflectionsEnabled ?? true;

  const mpLodSliderRaw = clampMultiplayerLodDistanceM(settings.multiplayerLodDistanceM, 42);
  const mpLodSliderUiVal = Number.isFinite(mpLodSliderRaw) ? mpLodSliderRaw : 205;

  const applyShadowQuality = (sq: ShadowQualityLevel) => {
    onChange({
      ...settings,
      shadowQuality: sq,
      shadowsEnabled: sq !== 'off',
    });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-2xl bg-stone-950/95 border border-stone-800 rounded-xl shadow-2xl max-h-[90dvh] flex flex-col relative overflow-hidden"
      >
        <div className="absolute inset-0 z-0 opacity-15 pointer-events-none">
          <img
            src={bgArtwork.path}
            alt=""
            className="w-full h-full object-cover object-center"
          />
        </div>

        {/* Sticky Header + Category Tabs */}
        <div className="relative z-10 px-5 pt-5 pb-3 border-b border-stone-800/90 bg-stone-950/85 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="settings-title" className="font-display text-2xl font-bold text-stone-100">
                Settings
              </h2>
              <p className="text-xs text-stone-400 mt-0.5">
                Camera angles, granular graphics FX, multiplayer LOD, world &amp; controls
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[40px] text-sm font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              Done
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Settings Categories"
            className="flex items-center gap-1 p-1 bg-stone-900/95 border border-stone-800 rounded-lg overflow-x-auto"
          >
            {SETTINGS_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex-1 min-w-[96px] py-1.5 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 text-stone-950 font-bold'
                      : 'text-stone-300 hover:text-white hover:bg-stone-800'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div className="relative z-10 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* TAB 1: CAMERA */}
          {activeTab === 'camera' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-stone-100">Camera Angle &amp; Lens</div>
                  <div className="text-[11px] text-stone-400">
                    Choose riding view, FOV, chase offset, and freecam movement speed
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      ...settings,
                      cameraPreset: DEFAULT_SETTINGS.cameraPreset,
                      cameraFov: DEFAULT_SETTINGS.cameraFov,
                      firstPersonFov: DEFAULT_SETTINGS.firstPersonFov,
                      chestMountFov: DEFAULT_SETTINGS.chestMountFov,
                      cameraDistance: DEFAULT_SETTINGS.cameraDistance,
                      cameraHeight: DEFAULT_SETTINGS.cameraHeight,
                      freecamSpeed: DEFAULT_SETTINGS.freecamSpeed,
                    });
                    onResetFirstPersonLook?.();
                  }}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                >
                  Reset Camera
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'chase', label: 'Chase Cam' },
                    { id: 'low', label: 'Low Pursuit' },
                    { id: 'side', label: 'Side Sprint' },
                    { id: 'cockpit', label: 'Cockpit' },
                    { id: 'chest', label: 'Chest Mount' },
                    { id: 'firstperson', label: 'First Person' },
                    { id: 'orbit', label: 'Orbit 360°' },
                    { id: 'freecam', label: 'Freecam' },
                  ] as Array<{ id: CameraPreset; label: string }>
                ).map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onChange({ ...settings, cameraPreset: cam.id })}
                    className={`py-2 px-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      settings.cameraPreset === cam.id
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>

              {(isFirstPerson || isChestMount) && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-stone-900/75 border border-stone-800">
                  <p className="text-[11px] text-amber-300/90">
                    {isChestMount
                      ? 'Chest Mount active: strapped to rider torso showing arms & front wheel. Drag to aim — view stays locked where you last dragged.'
                      : "First Person active: attached to rider's face. Drag to look around — locks at the last place you looked."}
                  </p>
                  {onResetFirstPersonLook && (
                    <button
                      type="button"
                      onClick={onResetFirstPersonLook}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-md text-stone-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Center Look
                    </button>
                  )}
                </div>
              )}

              {settings.cameraPreset === 'orbit' && (
                <p className="text-[11px] text-amber-300/90 p-2.5 rounded-lg bg-stone-900/75 border border-stone-800">
                  Orbit 360° active: drag across the viewport to rotate anywhere; scroll to zoom.
                </p>
              )}

              {settings.cameraPreset === 'freecam' && (
                <p className="text-[11px] text-amber-300/90 p-2.5 rounded-lg bg-stone-900/75 border border-stone-800">
                  Freecam active: drag to look around, scroll or press I/J/K/L/U/O to fly and open Montage Studio.
                </p>
              )}

              <div className="space-y-3 pt-1">
                <label className="block">
                  <div className="flex justify-between text-xs text-stone-300 mb-1">
                    <span>
                      {isFirstPerson
                        ? 'First-Person FOV'
                        : isChestMount
                        ? 'Chest Mount FOV'
                        : 'Field of View (FOV)'}
                    </span>
                    <span className="font-mono-num text-amber-400 font-semibold">
                      {isFirstPerson ? fpvFov : isChestMount ? chestFov : fov}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={isChestMount ? CHEST_MOUNT_FOV_MIN : 45}
                    max={isChestMount ? CHEST_MOUNT_FOV_MAX : isFirstPerson ? 120 : 95}
                    step={1}
                    aria-label={
                      isFirstPerson
                        ? 'First-Person FOV'
                        : isChestMount
                        ? 'Chest Mount FOV'
                        : 'Camera FOV'
                    }
                    value={isFirstPerson ? fpvFov : isChestMount ? chestFov : fov}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value);
                      onChange(
                        isFirstPerson
                          ? { ...settings, firstPersonFov: nextVal }
                          : isChestMount
                          ? { ...settings, chestMountFov: nextVal }
                          : { ...settings, cameraFov: nextVal }
                      );
                    }}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <div className="flex justify-between text-xs text-stone-300 mb-1">
                      <span>Chase Distance</span>
                      <span className="font-mono-num text-amber-400 font-semibold">
                        {dist.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2.0}
                      max={4.8}
                      step={0.1}
                      aria-label="Camera distance"
                      value={dist}
                      onChange={(e) =>
                        onChange({ ...settings, cameraDistance: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-xs text-stone-300 mb-1">
                      <span>Chase Height</span>
                      <span className="font-mono-num text-amber-400 font-semibold">
                        {height.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={2.4}
                      step={0.1}
                      aria-label="Camera height"
                      value={height}
                      onChange={(e) =>
                        onChange({ ...settings, cameraHeight: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>

                <FreecamSpeedControl
                  speed={settings.freecamSpeed ?? DEFAULT_SETTINGS.freecamSpeed}
                  onChange={(nextSpeed) => onChange({ ...settings, freecamSpeed: nextSpeed })}
                />
              </div>
            </div>
          )}

          {/* TAB 2: GRAPHICS & OPTIMIZATION */}
          {activeTab === 'graphics' && (
            <div className="space-y-4">
              {/* Overall Preset & FPS Cap */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-stone-800">
                <div>
                  <div className="text-xs font-semibold text-stone-200 mb-1.5">
                    Graphics Preset
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['low', 'balanced', 'high'] as QualityLevel[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onChange({ ...settings, quality: q })}
                        className={`py-2 px-2 text-xs font-semibold capitalize rounded-lg border transition-colors cursor-pointer ${
                          settings.quality === q
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-stone-200">Frame Rate Target</span>
                    <span className="text-xs font-mono-num text-amber-400 font-semibold">
                      {settings.fpsTarget === 0 ? 'Uncapped' : `${settings.fpsTarget} FPS`}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([0, 75, 90, 120] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onChange({ ...settings, fpsTarget: fps })}
                        className={`py-2 px-1 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          settings.fpsTarget === fps
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {fps === 0 ? 'Max' : `${fps}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Resolution Scale & Texture Anisotropy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-stone-800">
                <label className="block">
                  <div className="flex justify-between text-xs text-stone-300 mb-1">
                    <span className="font-semibold text-stone-200">Render Scale</span>
                    <span className="font-mono-num text-amber-400 font-semibold">
                      {Math.round(renderScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.0}
                    step={0.05}
                    aria-label="Render scale"
                    value={renderScale}
                    onChange={(e) =>
                      onChange({ ...settings, renderScale: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="text-[10px] text-stone-400 mt-0.5">
                    Lower scale boosts GPU frame rate smoothly
                  </div>
                </label>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-semibold text-stone-200">Texture Filtering (Anisotropy)</span>
                    <span className="font-mono-num text-amber-400 font-semibold">
                      {anisotropyLevel}x
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([1, 2, 4, 8] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => onChange({ ...settings, anisotropyLevel: level })}
                        className={`py-1.5 px-2 text-xs font-mono-num font-bold rounded-lg border transition-colors cursor-pointer ${
                          anisotropyLevel === level
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {level}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Granular Shadows */}
              <div className="pb-3 border-b border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Shadow Quality</div>
                    <div className="text-[11px] text-stone-400">
                      Turn off for max FPS or pick map shadow resolution (512–2048px)
                    </div>
                  </div>
                  <span className="text-xs font-mono-num font-bold text-amber-400 uppercase">
                    {shadowQuality}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['off', 'low', 'medium', 'high'] as ShadowQualityLevel[]).map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => applyShadowQuality(sq)}
                      className={`py-2 px-2 text-xs font-semibold capitalize rounded-lg border transition-colors cursor-pointer ${
                        shadowQuality === sq
                          ? 'bg-amber-400 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {sq}
                    </button>
                  ))}
                </div>

                <label
                  className={`block pt-0.5 transition-opacity ${
                    !(shadowsOn || (settings.mapId === 'city' && cityFxOn)) ? 'opacity-45' : ''
                  }`}
                >
                  <div className="flex justify-between text-xs text-stone-300 mb-1">
                    <span>Shadow Render Distance</span>
                    <span className="font-mono-num text-amber-400 font-semibold">
                      {shadowsOn || (settings.mapId === 'city' && cityFxOn)
                        ? `${settings.shadowDistance ?? SHADOW_DISTANCE_DEFAULT}m`
                        : 'Off'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={SHADOW_DISTANCE_MIN}
                    max={SHADOW_DISTANCE_MAX}
                    step={5}
                    disabled={!(shadowsOn || (settings.mapId === 'city' && cityFxOn))}
                    aria-label="Shadow render distance"
                    value={settings.shadowDistance ?? SHADOW_DISTANCE_DEFAULT}
                    onChange={(e) =>
                      onChange({ ...settings, shadowDistance: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
                  />
                </label>
              </div>

              {/* Skid Smoke Particles & Volumetric Clouds */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-stone-800">
                <div>
                  <div className="text-xs font-semibold text-stone-200 mb-1.5">
                    Skid Smoke &amp; Particle Detail
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['low', 'medium', 'high'] as ParticlesQualityLevel[]).map((pq) => (
                      <button
                        key={pq}
                        type="button"
                        onClick={() => onChange({ ...settings, particlesQuality: pq })}
                        className={`py-2 px-2 text-xs font-semibold capitalize rounded-lg border transition-colors cursor-pointer ${
                          particlesQuality === pq
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {pq}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Sky Clouds Layer</div>
                    <div className="text-[11px] text-stone-400">
                      Volumetric sky clouds on supported maps
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cloudsEnabled}
                    onClick={() => onChange({ ...settings, cloudsEnabled: !cloudsEnabled })}
                    className={`px-3.5 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      cloudsEnabled
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300'
                    }`}
                  >
                    {cloudsEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              {/* New York City Post-FX & Granular Sub-Toggles */}
              <div className="pb-3 border-b border-stone-800 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">
                      New York City Graphics &amp; FX Pipeline
                    </div>
                    <div className="text-[11px] text-stone-400">
                      Off by default for top FPS; enable to unlock Bloom, Sunrays, DOF &amp; Reflections
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="New York City Graphics & FX"
                    aria-checked={cityFxOn}
                    onClick={() =>
                      onChange({
                        ...settings,
                        cityGraphicsEnabled: !cityFxOn,
                      })
                    }
                    className={`px-4 py-2 min-h-[36px] text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      cityFxOn
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300'
                    }`}
                  >
                    {cityFxOn ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div
                  className={`p-3 rounded-lg bg-stone-900/60 border border-stone-800/80 space-y-2.5 transition-opacity ${
                    !cityFxOn ? 'opacity-50' : ''
                  }`}
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { key: 'bloomEnabled', label: 'Bloom', val: bloomEnabled },
                        { key: 'sunraysEnabled', label: 'Sunrays', val: sunraysEnabled },
                        { key: 'dofEnabled', label: 'Depth of Field', val: dofEnabled },
                        { key: 'reflectionsEnabled', label: 'Reflections', val: reflectionsEnabled },
                      ] as const
                    ).map((fx) => (
                      <button
                        key={fx.key}
                        type="button"
                        role="switch"
                        aria-checked={fx.val}
                        onClick={() => onChange({ ...settings, [fx.key]: !fx.val })}
                        className={`py-2 px-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                          fx.val
                            ? 'bg-amber-400/90 border-amber-400 text-stone-950 font-bold'
                            : 'bg-stone-900 border-stone-700 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <span className="truncate">{fx.label}</span>
                        <span className="text-[10px] font-bold uppercase">
                          {fx.val ? 'On' : 'Off'}
                        </span>
                      </button>
                    ))}
                  </div>

                  <label className={`block ${!bloomEnabled ? 'opacity-45' : ''}`}>
                    <div className="flex justify-between text-xs text-stone-300 mb-1">
                      <span>Bloom Intensity</span>
                      <span className="font-mono-num text-amber-400 font-semibold">
                        {bloomEnabled ? `${Math.round((bloomStrength / 1.5) * 100)}%` : 'Off'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      disabled={!bloomEnabled}
                      aria-label="Bloom intensity"
                      value={bloomStrength}
                      onChange={(e) =>
                        onChange({ ...settings, bloomStrength: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </label>
                </div>
              </div>

              {/* Culling, Render Distance, World LOD */}
              <div className="pb-3 border-b border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Occlusion Culling</div>
                    <div className="text-[11px] text-stone-400">
                      Cull hidden meshes behind camera and terrain ridges
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.occlusionCulling ?? true}
                    onClick={() =>
                      onChange({
                        ...settings,
                        occlusionCulling: !(settings.occlusionCulling ?? true),
                      })
                    }
                    className={`px-4 py-2 min-h-[36px] text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      (settings.occlusionCulling ?? true)
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300'
                    }`}
                  >
                    {(settings.occlusionCulling ?? true) ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <label className="block">
                  <div className="flex justify-between text-xs text-stone-300 mb-1">
                    <span>Render Distance &amp; Fog Fade-Out</span>
                    <span className="font-mono-num text-amber-400 font-semibold">
                      {settings.renderDistance ?? 350}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={120}
                    max={600}
                    step={25}
                    aria-label="Render distance"
                    value={settings.renderDistance ?? 350}
                    onChange={(e) =>
                      onChange({ ...settings, renderDistance: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </label>

                <div className="pt-1 space-y-2">
                  <div className="text-xs font-semibold text-stone-200">Map &amp; Car LOD Mode</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'off', label: 'Off' },
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'aggressive', label: 'Aggressive' },
                      ] as Array<{ id: Lcg3LodMode; label: string }>
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onChange({ ...settings, lcg3LodMode: mode.id })}
                        className={`py-2 px-3 min-h-[36px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          (settings.lcg3LodMode ?? 'balanced') === mode.id
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <label
                    className={`block transition-opacity ${
                      (settings.lcg3LodMode ?? 'balanced') === 'off' ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex justify-between text-xs text-stone-300 mb-1">
                      <span>Map &amp; Car LOD Switch Distance</span>
                      <span className="font-mono-num text-amber-400 font-semibold">
                        {(settings.lcg3LodMode ?? 'balanced') === 'off'
                          ? 'Off'
                          : `${Math.min(
                              settings.lcg3LodDistance ?? 140,
                              settings.renderDistance ?? 350
                            )}m`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={500}
                      step={10}
                      aria-label="LCG3 LOD distance"
                      disabled={(settings.lcg3LodMode ?? 'balanced') === 'off'}
                      value={settings.lcg3LodDistance ?? 140}
                      onChange={(e) =>
                        onChange({ ...settings, lcg3LodDistance: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </label>
                </div>
              </div>

              {/* Multiplayer Player LOD Continuous Slider (down to 0.5m) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">
                      Multiplayer Player LOD Distance
                    </div>
                    <div className="text-[11px] text-stone-400">
                      Distance where other players switch from full 3D model to lightweight proxy (as low as 0.5m)
                    </div>
                  </div>
                  <span
                    data-testid="mp-lod-distance-value"
                    className="text-xs font-mono-num font-bold text-amber-400 whitespace-nowrap shrink-0"
                  >
                    {mpLodSliderUiVal > MAX_MP_LOD_DISTANCE_M
                      ? 'Unlimited (Off)'
                      : `${mpLodSliderUiVal.toFixed(1)}m`}
                  </span>
                </div>

                <input
                  type="range"
                  min={MIN_MP_LOD_DISTANCE_M}
                  max={MAX_MP_LOD_DISTANCE_M + 5}
                  step={0.5}
                  aria-label="Multiplayer Player LOD Distance"
                  data-testid="mp-lod-distance-slider"
                  value={mpLodSliderUiVal}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onChange({
                      ...settings,
                      multiplayerLodDistanceM: val,
                      multiplayerPlayerLod:
                        val > MAX_MP_LOD_DISTANCE_M
                          ? 'off'
                          : val <= 20
                          ? 'aggressive'
                          : val <= 60
                          ? 'moderate'
                          : 'ease',
                    });
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono-num text-stone-500">
                  <span>0.5m (Ultra Low)</span>
                  <span>1m</span>
                  <span>25m</span>
                  <span>80m</span>
                  <span>Off / Full</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: WORLD & TIME */}
          {activeTab === 'world' && (
            <div className="space-y-4">
              {visibleMaps.length > 0 && (
                <div className="pb-3 border-b border-stone-800">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="text-sm font-semibold text-stone-100">Course / Map</div>
                    {isMultiplayer && (
                      <span className="text-[11px] font-semibold text-emerald-300">
                        Locked to New York City in Multiplayer
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {visibleMaps.map((m) => {
                      const lockedOut = isMultiplayer && m.id !== 'city';
                      const active = isMultiplayer ? m.id === 'city' : settings.mapId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={lockedOut}
                          onClick={() => {
                            if (!lockedOut) onChange({ ...settings, mapId: m.id });
                          }}
                          className={`text-left py-2 px-3 rounded-lg border transition-colors ${
                            lockedOut ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            active
                              ? 'bg-amber-400 border-amber-400 text-stone-950'
                              : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                          }`}
                        >
                          <div className="text-xs font-bold">{m.name}</div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              active ? 'text-stone-800' : 'text-stone-400'
                            }`}
                          >
                            {m.widthLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pb-3 border-b border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-stone-100">Time of Day</div>
                    <div className="text-[11px] text-stone-400">
                      Streetlights &amp; bike beams auto-switch ON from 5:30 PM – 5:30 AM
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono-num font-bold text-amber-400">
                      {formatTimeClock(settings.timeMinutes)}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                        isNightLightsActive(settings.timeMinutes)
                          ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                          : 'bg-stone-900 border-stone-700 text-stone-400'
                      }`}
                    >
                      {isNightLightsActive(settings.timeMinutes) ? 'LIGHTS ON' : 'DAYLIGHT'}
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1439}
                  step={5}
                  aria-label="Time of day"
                  value={settings.timeMinutes}
                  onChange={(e) => onChange({ ...settings, timeMinutes: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {TIME_PRESETS.map((preset) => {
                    const active = Math.abs(settings.timeMinutes - preset.minutes) < 12;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChange({ ...settings, timeMinutes: preset.minutes })}
                        className={`py-1.5 px-1.5 text-[11px] font-mono-num font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-amber-400 border-amber-400 text-stone-950 font-bold'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-sm font-semibold text-stone-100 mb-2">Weather Conditions</div>
                <div className="grid grid-cols-2 gap-2">
                  {WEATHER_OPTIONS.map((w) => {
                    const active = settings.weather === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChange({ ...settings, weather: w.id })}
                        className={`text-left py-2 px-3 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <div className="text-xs font-bold">{w.label}</div>
                        <div
                          className={`text-[10px] mt-0.5 leading-tight ${
                            active ? 'text-stone-800' : 'text-stone-400'
                          }`}
                        >
                          {w.effectHint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CONTROLS & AUDIO */}
          {activeTab === 'controls' && (
            <div className="space-y-4">
              <div className="pb-3 border-b border-stone-800">
                <div className="text-sm font-semibold text-stone-100 mb-2">Controls Layout</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto Detect' },
                      { id: 'touch', label: 'Mobile Touch' },
                      { id: 'keyboard', label: 'Keyboard' },
                    ] as Array<{ id: ControlScheme; label: string }>
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChange({ ...settings, controlScheme: c.id })}
                      className={`py-2 px-3 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        settings.controlScheme === c.id
                          ? 'bg-amber-400 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pb-3 border-b border-stone-800">
                <div>
                  <div className="text-sm font-semibold text-stone-100">
                    Customize Play Buttons
                  </div>
                  <div className="text-xs text-stone-400">
                    Drag steering, pedal, sprint, skid, hop, and wheelie buttons anywhere on screen, resize, or adjust opacity
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isHudLayoutModified(settings.hudLayout ?? loadHudLayoutFromStorage()) && (
                    <button
                      type="button"
                      onClick={() => {
                        saveHudLayoutToStorage(null);
                        onChange({ ...settings, hudLayout: null });
                      }}
                      className="px-2.5 py-2 min-h-[40px] text-[11px] font-semibold text-stone-300 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="settings-customize-buttons-btn"
                    onClick={() => setHudEditorOpen(true)}
                    className="px-4 py-2 min-h-[40px] text-xs font-bold text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Customize
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pb-3 border-b border-stone-800">
                <div>
                  <div className="text-sm font-semibold text-stone-100">
                    Fullscreen Landscape (Mobile)
                  </div>
                  <div className="text-xs text-stone-400">
                    Automatically enters fullscreen landscape mode on mobile when riding
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.mobileFullscreenLandscape}
                  onClick={() =>
                    onChange({
                      ...settings,
                      mobileFullscreenLandscape: !settings.mobileFullscreenLandscape,
                    })
                  }
                  className={`px-4 py-2 min-h-[40px] text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.mobileFullscreenLandscape
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300'
                  }`}
                >
                  {settings.mobileFullscreenLandscape ? 'Enabled' : 'Manual'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-sm font-semibold text-stone-100 mb-2">Speed Unit</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['kmh', 'mph'] as SpeedUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => onChange({ ...settings, speedUnit: u })}
                        className={`py-2 px-3 min-h-[40px] text-xs font-semibold uppercase rounded-lg border transition-colors cursor-pointer ${
                          settings.speedUnit === u
                            ? 'bg-amber-400 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-700 text-stone-300'
                        }`}
                      >
                        {u === 'kmh' ? 'km/h' : 'mph'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-sm font-semibold text-stone-100 mb-2">Sound FX</div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.soundEnabled}
                    onClick={() => onChange({ ...settings, soundEnabled: !settings.soundEnabled })}
                    className={`w-full py-2 px-3 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      settings.soundEnabled
                        ? 'bg-amber-400 border-amber-400 text-stone-950'
                        : 'bg-stone-900 border-stone-700 text-stone-300'
                    }`}
                  >
                    {settings.soundEnabled ? 'Audio On' : 'Muted'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: MAP & ASSISTS */}
          {activeTab === 'assists' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-800">
                <div>
                  <div className="text-sm font-semibold text-stone-100">Infinite Stamina</div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Non-paying maps only (Swiss Alps, Manila Alleycat, Philippines, LCG3 Mega World, New York City).
                    Disabled on Alpine Pass, Criterium Race, and 200m Drag Sprint.
                  </p>
                  {settings.infiniteStamina && isPayingMap(settings.mapId) && (
                    <p className="text-xs text-amber-400 mt-1">
                      Inactive on the selected paying map.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Infinite Stamina"
                  aria-checked={Boolean(settings.infiniteStamina)}
                  onClick={() =>
                    onChange({ ...settings, infiniteStamina: !settings.infiniteStamina })
                  }
                  className={`shrink-0 py-2 px-4 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    settings.infiniteStamina
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  {settings.infiniteStamina ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-stone-100">Disable Traffic</div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Removes cars, trucks, and other road bikers on non-race maps (Alpine Pass, Swiss Alps,
                    Manila Alleycat, Philippines, LCG3 Mega World, New York City). Inactive on Criterium Race and 200m Drag Sprint.
                  </p>
                  {settings.disableTraffic && isRaceMap(settings.mapId) && (
                    <p className="text-xs text-amber-400 mt-1">
                      Inactive on the selected race map.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Disable Traffic"
                  aria-checked={Boolean(settings.disableTraffic)}
                  onClick={() =>
                    onChange({ ...settings, disableTraffic: !settings.disableTraffic })
                  }
                  className={`shrink-0 py-2 px-4 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    settings.disableTraffic
                      ? 'bg-amber-400 border-amber-400 text-stone-950'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                  }`}
                >
                  {settings.disableTraffic ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-stone-100">
                      Local Bike &amp; Mesh Storage
                    </div>
                    <p className="text-xs text-stone-400 mt-0.5 leading-relaxed">
                      Uploaded bikes, wheelsets, and GLB/OBJ meshes are saved in the cloud and
                      downloaded once to this device so 500+ riders can play fast with minimal cloud
                      reads.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide border ${
                      localSyncProgress?.stage === 'downloading' ||
                      localSyncProgress?.stage === 'checking'
                        ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                        : localSyncProgress?.stage === 'offline'
                          ? 'bg-stone-800 border-stone-600 text-stone-300'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    {localSyncProgress?.stage === 'downloading'
                      ? 'Downloading'
                      : localSyncProgress?.stage === 'checking'
                        ? 'Checking'
                        : localSyncProgress?.stage === 'offline'
                          ? 'Offline Cache'
                          : 'Saved Locally'}
                  </span>
                </div>

                {(localSyncProgress?.stage === 'downloading' ||
                  localSyncProgress?.stage === 'checking') &&
                  localSyncProgress.totalItems > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between text-[11px] text-stone-300">
                        <span className="truncate pr-2">{localSyncProgress.message}</span>
                        <span className="font-mono-num text-amber-400 font-semibold shrink-0">
                          {localSyncProgress.completedItems}/{localSyncProgress.totalItems}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-stone-800 overflow-hidden">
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

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Cloud Items Saved</div>
                    <div className="font-mono-num text-lg font-bold text-stone-100 mt-0.5">
                      {cacheStats?.itemCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Cached GLB/OBJ</div>
                    <div className="font-mono-num text-lg font-bold text-stone-100 mt-0.5">
                      {cacheStats?.blobCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Device Space Used</div>
                    <div className="font-mono-num text-lg font-bold text-amber-400 mt-0.5">
                      {formatLocalBytes(cacheStats?.totalBytes ?? 0)}
                    </div>
                  </div>
                </div>

                {cacheStats?.lastSyncedAt && (
                  <p className="text-[11px] text-stone-500">
                    Last verified: {new Date(cacheStats.lastSyncedAt).toLocaleString()}
                    {cacheStats.persistentGranted ? ' · Persistent storage enabled' : ''}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {onSyncCloudAssets && (
                    <button
                      type="button"
                      disabled={storageBusy}
                      onClick={async () => {
                        setStorageBusy(true);
                        try {
                          await onSyncCloudAssets();
                        } finally {
                          await refreshCacheStats();
                          setStorageBusy(false);
                        }
                      }}
                      className="px-4 py-2 min-h-[40px] text-xs font-bold rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {storageBusy ? 'Syncing…' : 'Sync Updates'}
                    </button>
                  )}
                  {onRedownloadCloudAssets && (
                    <button
                      type="button"
                      disabled={storageBusy}
                      onClick={async () => {
                        setStorageBusy(true);
                        try {
                          await onRedownloadCloudAssets();
                        } finally {
                          await refreshCacheStats();
                          setStorageBusy(false);
                        }
                      }}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      Redownload All
                    </button>
                  )}
                  {onClearLocalAssetCache && (
                    <button
                      type="button"
                      disabled={storageBusy}
                      onClick={async () => {
                        setStorageBusy(true);
                        try {
                          await onClearLocalAssetCache();
                        } finally {
                          await refreshCacheStats();
                          setStorageBusy(false);
                        }
                      }}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg bg-stone-950 hover:bg-red-950/60 border border-stone-700 hover:border-red-700/60 text-stone-300 hover:text-red-200 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      Clear Local Cache
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {hudEditorOpen && (
        <HudLayoutEditorModal
          initialLayout={settings.hudLayout ?? loadHudLayoutFromStorage()}
          onSave={(nextLayout) => {
            const clean = isHudLayoutModified(nextLayout) ? nextLayout : null;
            saveHudLayoutToStorage(clean);
            onChange({ ...settings, hudLayout: clean });
            setHudEditorOpen(false);
          }}
          onClose={() => setHudEditorOpen(false)}
        />
      )}
    </div>
  );
};
