import React from 'react';
import {
  ALL_MTB_FRAMESETS,
  BikeConfig,
  FRAMESETS,
  GEAR_RATIOS,
  MAPS,
  MapId,
  MTB_FORKS,
  MTB_WHEEL_SIZES,
  MTB_WHEELSETS,
  WHEELSETS,
} from '../game/types';
import { BetaStatusSnapshot, PlayerAccountPublic } from '../game/accountTypes';
import {
  formatVersionBadge,
  isCatalogItemAvailableForUser,
  isDeveloperAccount,
} from '../game/devStudioMath';
import type { DevPublicState } from '../game/devStudioTypes';
import { PlayerProgression, getRankTier } from '../game/playerStats';
import { PWAInstallButton } from './PWAInstallButton';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';

interface TitleMenuProps {
  bikeConfig: BikeConfig;
  mapId: MapId;
  bestScore: number;
  progression: PlayerProgression;
  activePlayers: number;
  account?: PlayerAccountPublic | null;
  betaStatus?: BetaStatusSnapshot;
  devPublicState?: DevPublicState | null;
  isFullscreen: boolean;
  wallpaperId?: string;
  onSelectMap: (id: MapId) => void;
  onPlay: () => void;
  onOpenMultiplayer?: () => void;
  onOpenCustomize: () => void;
  onOpenStats: () => void;
  onOpenSettings: () => void;
  onOpenFrameBuilder?: () => void;
  onOpenHandlebarBuilder?: () => void;
  onOpenDevStudio?: () => void;
  onOpenVersionNews?: () => void;
  onSignOut?: () => void;
  cloudUserEmail?: string | null;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error' | 'quota';
  cloudSyncMessage?: string | null;
  onConnectGoogleCloud?: () => void;
  onToggleFullscreen: () => void;
  onQuitToPortrait: () => void;
}

export const TitleMenu: React.FC<TitleMenuProps> = ({
  bikeConfig,
  mapId,
  bestScore,
  progression,
  activePlayers,
  account = null,
  betaStatus,
  devPublicState = null,
  isFullscreen,
  onSelectMap,
  onPlay,
  onOpenMultiplayer,
  onOpenCustomize,
  onOpenStats,
  onOpenSettings,
  onOpenFrameBuilder,
  onOpenHandlebarBuilder,
  onOpenDevStudio,
  onOpenVersionNews,
  onSignOut,
  cloudUserEmail = null,
  cloudSyncStatus = 'idle',
  cloudSyncMessage = null,
  onConnectGoogleCloud,
  onToggleFullscreen,
  onQuitToPortrait,
  wallpaperId,
}) => {
  const currentArtwork = getArtworkById(wallpaperId);
  const [cardBgArtwork] = React.useState(() => getRandomArtwork());

  const handleMapClick = (clickedMapId: MapId) => {
    onSelectMap(clickedMapId);
  };

  const isDevUser = isDeveloperAccount(account);
  const avail = devPublicState?.availability;
  const activeDevBike = bikeConfig.devBikeId
    ? devPublicState?.customBikes.find((b) => b.id === bikeConfig.devBikeId) ?? null
    : devPublicState?.stockBikeOverrides?.[
        bikeConfig.category === 'mtb' ? bikeConfig.mtbFrameset : bikeConfig.frameset
      ] ?? null;
  const frameBuilderAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:frame-builder',
    isDevUser,
    true
  );
  const handlebarMakerAvail = isCatalogItemAvailableForUser(
    avail,
    'feature:handlebar-maker',
    isDevUser,
    true
  );
  const activeMapAvail = isCatalogItemAvailableForUser(
    avail,
    `feature:map-${mapId}`,
    isDevUser,
    true
  );
  const currentVersionLabel = formatVersionBadge(
    devPublicState?.versionState?.currentVersion ?? '1.0.0'
  );

  const rank = getRankTier(progression.rankPoints);
  const visibleMaps = MAPS.filter((m) =>
    isCatalogItemAvailableForUser(avail, `feature:map-${m.id}`, isDevUser, true)
  );
  const activeMap = visibleMaps.find((m) => m.id === mapId) ?? visibleMaps[0] ?? null;
  const isMtb = bikeConfig.category === 'mtb';
  const frameName = activeDevBike
    ? activeDevBike.name
    : isMtb
    ? ALL_MTB_FRAMESETS.find((f) => f.id === bikeConfig.mtbFrameset)?.name ?? 'MTB Frame'
    : bikeConfig.frameset === 'custom'
    ? 'Custom Frame'
    : FRAMESETS.find((f) => f.id === bikeConfig.frameset)?.name ?? 'Track Frame';
  const mtbWheelSizeLabel =
    MTB_WHEEL_SIZES.find((s) => s.id === bikeConfig.mtbWheelSize)?.id ?? '29er';
  const customWsId = isMtb
    ? bikeConfig.mtbWheelset.startsWith('custom:')
      ? bikeConfig.mtbWheelset.slice(7)
      : null
    : bikeConfig.wheelset.startsWith('custom:')
    ? bikeConfig.wheelset.slice(7)
    : null;
  const customWsName = customWsId
    ? devPublicState?.customWheelsets?.find(
        (w) => w.id === customWsId && w.chassis === bikeConfig.category
      )?.name
    : undefined;
  const mtbWheelsetName =
    (isMtb ? customWsName : undefined) ??
    MTB_WHEELSETS.find((w) => w.id === bikeConfig.mtbWheelset)?.name ??
    'FFWD Carbon';
  const fixieWheelsetName =
    (!isMtb ? customWsName : undefined) ??
    WHEELSETS.find((w) => w.id === bikeConfig.wheelset)?.name ??
    'Track Wheels';
  const specDetail = isMtb
    ? `${MTB_FORKS.find((f) => f.id === bikeConfig.mtbFork)?.name ?? 'Rigid Fork'} · ${mtbWheelSizeLabel} ${mtbWheelsetName}`
    : fixieWheelsetName;
  const gearLabel = isMtb
    ? `${bikeConfig.mtbChainringTeeth}T × 11–32T`
    : GEAR_RATIOS.find((g) => g.id === bikeConfig.gearRatioId)?.label ?? '49 / 15';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-6 lg:p-8 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
      {/* Top Row: Compact Brand Card + Pinned Top-Right Fullscreen Utility */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 min-h-0">
        <div className="flex flex-col items-start w-full max-w-md sm:max-w-lg min-w-0 max-h-[calc(100dvh-4.5rem)] overflow-y-auto pointer-events-auto bg-stone-950/92 border border-stone-800 rounded-2xl p-3.5 sm:p-5 [@media(max-height:520px)]:p-3 shadow-2xl relative overflow-hidden">
          {/* Background Artwork Texture Overlay */}
          <div className="absolute inset-0 z-0 opacity-15 pointer-events-none">
            <img src={cardBgArtwork.path} alt="" className="w-full h-full object-cover object-center" />
          </div>
          <div className="relative z-10 w-full">
          <div className="w-full h-24 sm:h-28 [@media(max-height:520px)]:h-16 mb-2.5 rounded-xl overflow-hidden border border-stone-800 bg-stone-900 shrink-0">
            <img
              src={currentArtwork.path}
              alt={currentArtwork.name}
              className="w-full h-full object-cover object-center"
            />
          </div>
          <div className="flex items-center gap-2.5 mb-2 w-full">
            <svg
              viewBox="0 0 48 48"
              className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 drop-shadow-md"
              aria-hidden="true"
            >
              <circle cx="24" cy="24" r="21" fill="#1c1917" stroke="#f59e0b" strokeWidth="2.5" />
              <circle cx="24" cy="24" r="14" fill="none" stroke="#e7e5e4" strokeWidth="2" strokeDasharray="4 3" />
              <circle cx="24" cy="24" r="5" fill="#f59e0b" />
              <path
                d="M24 9 L24 19 M24 29 L24 39 M11 16.5 L19.5 21.5 M28.5 26.5 L37 31.5 M37 16.5 L28.5 21.5 M19.5 26.5 L11 31.5"
                stroke="#e7e5e4"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-100 leading-none truncate">
                    BRAKELESS
                  </h1>
                  <button
                    type="button"
                    data-testid="menu-version-badge"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onOpenVersionNews?.();
                    }}
                    title="View patch notes & update news"
                    className="px-1.5 py-0.5 text-[10px] font-mono-num font-bold text-amber-300 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded cursor-pointer shrink-0"
                  >
                    {currentVersionLabel}
                  </button>
                </div>
                <span
                  data-testid="active-players-count"
                  className="text-[11px] font-mono-num font-semibold text-emerald-300 bg-stone-900 border border-stone-700 rounded-md px-2 py-0.5 whitespace-nowrap shrink-0"
                >
                  Active Players: {activePlayers}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs font-medium text-stone-400 mt-0.5 truncate">
                {activeMap ? `${activeMap.name} · ${activeMap.widthLabel}` : 'No courses available'}
              </p>
            </div>
          </div>

          {account && (
            <div className="w-full flex items-center justify-between gap-2 bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-1.5 mb-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] min-w-0">
                <span className="font-bold text-amber-300 truncate">@{account.username}</span>
                <span className="text-stone-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-stone-300">
                  Rider #{account.betaSlot}
                </span>
                <span className="text-stone-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-emerald-300">
                  DS {progression.dsWins ?? 0}W-{progression.dsLosses ?? 0}L
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onSignOut && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSignOut();
                    }}
                    className="px-2 py-1 text-[10px] font-semibold text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 border border-stone-700 rounded-md transition-colors cursor-pointer shrink-0"
                  >
                    Sign Out
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Course Picker */}
          {visibleMaps.length > 0 && (
            <div
              role="group"
              aria-label="Course selector"
              className="w-full grid grid-cols-2 gap-1.5 mb-2.5"
            >
              {visibleMaps.map((m) => {
                const active = m.id === mapId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleMapClick(m.id);
                    }}
                    className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors min-w-0 cursor-pointer ${
                      active
                        ? 'bg-stone-800 border-amber-400 text-stone-100'
                        : 'bg-stone-900/70 border-stone-800 text-stone-300 hover:border-stone-600'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight truncate">
                      {m.name}
                    </div>
                    <div className="text-[10px] text-stone-400 mt-0.5 truncate">{m.widthLabel}</div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs font-medium text-stone-300 mb-3">
            <span className="font-bold text-amber-400">{isMtb ? 'MTB CRIT' : 'FIXIE'}</span>
            <span aria-hidden="true">·</span>
            <span>{frameName}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-full">{specDetail}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-400">{gearLabel}</span>
            <span aria-hidden="true">·</span>
            <span data-testid="title-rank-label" className="text-stone-200 font-semibold">
              {rank.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-emerald-400">
              {progression.skillPoints} SP
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="title-cash-balance" className="font-mono-num text-amber-300 font-semibold">
              ₱{progression.cash.toLocaleString()}
            </span>
            {bestScore > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">Best {bestScore.toLocaleString()}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full">
            <button
              type="button"
              data-start="true"
              disabled={!activeMapAvail}
              onClick={(e) => {
                e.currentTarget.blur();
                if (activeMapAvail) onPlay();
              }}
              className="font-display px-4 sm:px-5 py-2 min-h-[40px] text-xs sm:text-sm font-bold tracking-wide text-stone-950 bg-amber-400 hover:bg-amber-300 active:bg-amber-500 disabled:bg-stone-800 disabled:text-stone-500 rounded-lg shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-950"
            >
              {!activeMapAvail
                ? 'Map Unavailable'
                : mapId === 'alleycat' || mapId === 'philippines' || mapId === 'lcg3' || mapId === 'city'
                ? 'Play Free Roam'
                : mapId === 'philippines-race'
                ? 'Start Criterium Race'
                : mapId === 'drag-sprint'
                ? 'Queue Drag Sprint'
                : 'Play Downhill'}
            </button>

            {onOpenMultiplayer && (
              <button
                type="button"
                data-testid="open-multiplayer-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenMultiplayer();
                }}
                className="px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-bold text-emerald-300 bg-stone-900/95 hover:bg-stone-800 border border-emerald-500/70 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                Multiplayer
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenCustomize();
              }}
              className="px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-stone-100 bg-stone-900/90 hover:bg-stone-800 border border-stone-700 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              Customize Bike
            </button>

            {frameBuilderAvail && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenFrameBuilder?.();
                }}
                className="px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-amber-400 bg-stone-900/90 hover:bg-stone-800 border border-amber-500/60 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                Frame Builder
              </button>
            )}

            {handlebarMakerAvail && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenHandlebarBuilder?.();
                }}
                className="px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-sky-300 bg-stone-900/90 hover:bg-stone-800 border border-sky-500/60 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                Handlebar Maker
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenStats();
              }}
              className={`px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                progression.skillPoints > 0
                  ? 'text-emerald-300 bg-stone-900/95 hover:bg-stone-800 border-emerald-500/70'
                  : 'text-stone-100 bg-stone-900/90 hover:bg-stone-800 border-stone-700'
              }`}
            >
              {progression.skillPoints > 0
                ? `Rank & Stats (${progression.skillPoints} SP)`
                : 'Rank & Stats'}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="px-3 sm:px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-stone-100 bg-stone-900/90 hover:bg-stone-800 border border-stone-700 rounded-lg shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              Settings
            </button>

            <PWAInstallButton variant="menu" />
          </div>
          </div>
        </div>

        {/* Top-Right Fullscreen, Dev Studio (Kaito+CHUCKWRKS Only) & Quit Controls */}
        <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
          {isDevUser && onOpenDevStudio && (
            <button
              type="button"
              data-testid="open-dev-studio-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenDevStudio();
              }}
              className="h-9 px-2.5 flex items-center gap-1.5 bg-stone-950/92 hover:bg-amber-400 hover:text-stone-950 border border-amber-500/70 rounded-xl text-[11px] font-mono-num font-bold text-amber-300 shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>DEV</span>
            </button>
          )}
          <button
            type="button"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen landscape'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            className="h-10 px-3 flex items-center gap-2 bg-stone-950/88 hover:bg-stone-800 border border-stone-800 rounded-xl text-xs font-semibold text-stone-100 shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2">
              {isFullscreen ? (
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              ) : (
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              )}
            </svg>
            <span className="hidden md:inline">
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </span>
          </button>

          <button
            type="button"
            aria-label="Quit fullscreen to portrait"
            onClick={(e) => {
              e.currentTarget.blur();
              onQuitToPortrait();
            }}
            className="h-10 px-3 flex items-center justify-center bg-stone-950/88 hover:bg-rose-950 border border-stone-800 hover:border-rose-500/60 rounded-xl text-xs font-semibold text-stone-200 hover:text-rose-200 shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Quit
          </button>
        </div>
      </div>

      {/* Bottom Safe Margin Control Hint */}
      <div className="text-center sm:text-left">
        <p className="inline-block text-xs sm:text-sm [@media(max-height:480px)]:text-xs font-medium text-stone-100 bg-stone-950/75 px-3.5 py-1.5 rounded-md">
          {mapId === 'drag-sprint'
            ? 'Launch on GO (Space / W) · Time Left (A) & Right (D) Pedal Strokes · 3 False Starts = Loss'
            : mapId === 'philippines-race'
            ? 'A / D Steer · W Pedal · Shift Sprint · Q / E Shift · F Aero Mode · S / Space Brake · C Cam'
            : isMtb
            ? 'A / D Steer · W Pedal · Shift Sprint · Q / E Shift · S / Space Brake · C Cam'
            : 'A / D Steer · W Pedal · Shift Sprint · S / Space Skid · C Cam'}
        </p>
      </div>
    </div>
  );
};
