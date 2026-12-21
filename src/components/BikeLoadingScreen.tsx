import React from 'react';
import { BikeAssetLoadingSnapshot } from '../game/bikeLoading';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';
import {
  type CharacterVariantId,
  getCharacterVariantOption,
} from '../game/types';

export interface CharacterSwitchLoadingState {
  variantId: CharacterVariantId;
  progress01: number;
  loaded: boolean;
  statusText?: string;
}

interface BikeLoadingScreenProps {
  snapshot: BikeAssetLoadingSnapshot;
  characterSwitch?: CharacterSwitchLoadingState | null;
  errorMessage: string | null;
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  onRetry: () => void;
  onDismissError?: () => void;
}

export const BikeLoadingScreen: React.FC<BikeLoadingScreenProps> = ({
  snapshot,
  characterSwitch = null,
  errorMessage,
  wallpaperId,
  devPublicState,
  onRetry,
  onDismissError,
}) => {
  const isCharacterMode = Boolean(characterSwitch) || snapshot.characterLoadingOnly;
  const charVariant = characterSwitch
    ? characterSwitch.variantId
    : snapshot.characterVariantId;
  const charOption = getCharacterVariantOption(charVariant);

  const rawProgress = characterSwitch
    ? characterSwitch.progress01
    : snapshot.progress01;
  const pct = Math.max(0, Math.min(100, Math.round(rawProgress * 100)));
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = React.useState(() => getRandomArtwork(devPublicState?.customArtworks));

  const displayItems: Array<{ id: string; label: string; loaded: boolean; failed?: boolean }> =
    isCharacterMode
      ? [
          {
            id: `character-glb-${charOption.id}`,
            label: `${charOption.name} 3D Model (GLB)`,
            loaded: characterSwitch ? characterSwitch.loaded : !snapshot.characterLoadingOnly,
          },
          {
            id: `character-rig-${charOption.id}`,
            label: 'Skinned Cyclist Skeleton & Bike Pose',
            loaded: Boolean(
              (characterSwitch ? characterSwitch.loaded : !snapshot.characterLoadingOnly) &&
                rawProgress >= 0.92
            ),
          },
        ]
      : snapshot.items;

  const statusText = characterSwitch
    ? characterSwitch.statusText ||
      (characterSwitch.loaded
        ? `Equipping ${charOption.name}…`
        : snapshot.characterStatus)
    : snapshot.characterLoadingOnly
    ? snapshot.characterStatus
    : snapshot.pendingLabel;

  return (
    <div
      data-testid={isCharacterMode ? 'character-loading-screen' : 'bike-loading-screen'}
      role="dialog"
      aria-modal="true"
      aria-label={isCharacterMode ? `Loading ${charOption.name}` : `Loading ${snapshot.frameLabel}`}
      className="fixed inset-0 z-[65] w-screen h-screen overflow-hidden flex flex-col justify-between bg-stone-950 select-none"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-45 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/60 to-stone-950/80" />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/85 via-stone-950/20 to-stone-950/70" />
      </div>

      {/* Top edge bar */}
      <div className="relative z-10 flex items-start justify-between gap-4 px-5 sm:px-10 lg:px-14 pt-5 sm:pt-9 lg:pt-12">
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-[10px] sm:text-xs font-mono-num font-bold uppercase tracking-[0.22em] text-amber-400">
            {isCharacterMode
              ? 'RIDER CHARACTER'
              : snapshot.hasCustomMeshes
              ? `${snapshot.categoryLabel} · 3D MESHES`
              : snapshot.categoryLabel}
          </div>
          {isCharacterMode && (
            <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
              <span
                className="w-3.5 h-3.5 border border-stone-500"
                style={{ backgroundColor: charOption.helmetHex }}
              />
              <span
                className="w-3.5 h-3.5 border border-stone-500"
                style={{ backgroundColor: charOption.primaryHex }}
              />
              <span
                className="w-3.5 h-3.5 border border-stone-500"
                style={{ backgroundColor: charOption.accentHex }}
              />
            </div>
          )}
        </div>
        <div className="font-display font-mono-num text-3xl sm:text-5xl font-bold text-amber-400 shrink-0 tabular-nums leading-none">
          {pct}%
        </div>
      </div>

      {/* Bottom edge content */}
      <div className="relative z-10 px-5 sm:px-10 lg:px-14 pb-6 sm:pb-10 lg:pb-12 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="min-w-0">
            <h2 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold text-stone-100 leading-none tracking-tight truncate">
              {isCharacterMode ? charOption.name : snapshot.frameLabel}
            </h2>
            <p className="text-xs sm:text-base font-medium text-stone-300 mt-2 truncate">
              {isCharacterMode
                ? charOption.spec
                : snapshot.hasCustomMeshes
                ? 'Downloading & preparing frameset, wheelset, and part meshes'
                : snapshot.forkLabel
                ? `Frameset & ${snapshot.forkLabel} · 3D Model`
                : 'Loading 3D Frameset & Cockpit Models'}
            </p>
          </div>

          <div className="w-full lg:w-80 xl:w-96 max-h-[34vh] overflow-y-auto border-t border-stone-700/70 divide-y divide-stone-800/70 pr-1">
            {displayItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 py-1.5 text-[11px] sm:text-xs"
              >
                <span
                  className={
                    item.loaded ? 'text-stone-300 truncate' : 'text-stone-100 font-medium truncate'
                  }
                >
                  {item.label}
                </span>
                <span
                  className={`font-mono-num text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                    item.loaded
                      ? 'text-emerald-400'
                      : item.failed
                      ? 'text-rose-400'
                      : 'text-amber-300 animate-pulse'
                  }`}
                >
                  {item.loaded ? 'Loaded' : item.failed ? 'Failed' : 'Loading'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {errorMessage ? (
          <div
            data-testid="bike-loading-error"
            className="border-t border-rose-500/70 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="text-xs font-display font-bold text-rose-300 uppercase tracking-wider">
                {isCharacterMode
                  ? 'Character Load Failed'
                  : snapshot.hasCustomMeshes
                  ? '3D Mesh Load Failed'
                  : 'Frameset Load Failed'}
              </div>
              <p className="text-xs sm:text-sm text-rose-100 mt-1 break-words">{errorMessage}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  className="min-h-[44px] py-2.5 px-5 bg-stone-900 hover:bg-stone-800 border border-stone-600 text-stone-100 font-display font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
                >
                  Continue
                </button>
              )}
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[44px] py-2.5 px-6 bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
              >
                Retry Load
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-medium text-stone-200">
              <span data-testid="bike-loading-status" className="truncate">
                {statusText}
              </span>
              <span className="font-mono-num text-xs text-stone-300 shrink-0 tabular-nums">
                {isCharacterMode
                  ? `${displayItems.filter((it) => it.loaded).length}/${displayItems.length}`
                  : `${snapshot.loadedCount}/${snapshot.totalCount}`}
              </span>
            </div>
            <div className="h-1.5 sm:h-2 w-full bg-stone-800/80 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-150"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

