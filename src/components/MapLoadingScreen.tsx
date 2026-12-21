import React from 'react';
import { getMapLoadingProfile } from '../game/mapLoadingProfile';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { MapId } from '../game/types';
import type { DevPublicState } from '../game/devStudioTypes';

interface MapLoadingScreenProps {
  mapId: MapId;
  progress01: number;
  status: string;
  errorMessage: string | null;
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  onRetry: () => void;
  onCancelToMenu: () => void;
}

export const MapLoadingScreen: React.FC<MapLoadingScreenProps> = ({
  mapId,
  progress01,
  status,
  errorMessage,
  wallpaperId,
  devPublicState,
  onRetry,
  onCancelToMenu,
}) => {
  const profile = getMapLoadingProfile(mapId);
  const pct = Math.max(0, Math.min(100, Math.round(progress01 * 100)));
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = React.useState(() => getRandomArtwork(devPublicState?.customArtworks));

  return (
    <div
      data-testid="map-loading-screen"
      role="dialog"
      aria-modal="true"
      aria-label={`Loading ${profile.title}`}
      className="fixed inset-0 z-30 w-screen h-screen overflow-hidden flex flex-col justify-between bg-stone-950 select-none"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-50 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-stone-950/75" />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/85 via-stone-950/20 to-stone-950/65" />
      </div>

      {/* Top edge bar */}
      <div className="relative z-10 flex items-start justify-between gap-4 px-5 sm:px-10 lg:px-14 pt-5 sm:pt-9 lg:pt-12">
        <div className="min-w-0">
          <div className="text-[10px] sm:text-xs font-mono-num font-bold uppercase tracking-[0.22em] text-amber-400">
            {profile.detailBadge}
          </div>
          <div className="text-xs sm:text-sm font-medium text-stone-300 mt-0.5">
            Loading Course
          </div>
        </div>
        <div className="font-display font-mono-num text-3xl sm:text-5xl font-bold text-amber-400 shrink-0 tabular-nums leading-none">
          {pct}%
        </div>
      </div>

      {/* Bottom edge content */}
      <div className="relative z-10 px-5 sm:px-10 lg:px-14 pb-6 sm:pb-10 lg:pb-12 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="min-w-0">
            <h2 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold text-stone-100 leading-none tracking-tight">
              {profile.title}
            </h2>
            <p className="text-xs sm:text-base font-medium text-stone-300 mt-2">
              {profile.subtitle}
            </p>
          </div>
          <p className="text-xs sm:text-sm font-medium text-stone-300 max-w-md border-l-2 border-amber-400/70 pl-3.5 leading-relaxed">
            {profile.detailSummary}
          </p>
        </div>

        {errorMessage ? (
          <div
            data-testid="map-loading-error"
            className="border-t border-rose-500/70 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="text-xs font-display font-bold text-rose-300 uppercase tracking-wider">
                Map Load Failed
              </div>
              <p className="text-xs sm:text-sm text-rose-100 mt-1 break-words">{errorMessage}</p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[44px] py-2.5 px-5 bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
              >
                Retry Load
              </button>
              <button
                type="button"
                onClick={onCancelToMenu}
                className="min-h-[44px] py-2.5 px-5 bg-stone-800/90 hover:bg-stone-700 text-stone-200 font-semibold text-xs uppercase tracking-wider border border-stone-700 cursor-pointer transition-colors"
              >
                Back to Menu
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-medium text-stone-200">
              <span data-testid="map-loading-status" className="truncate">
                {status}
              </span>
              <span className="font-mono-num text-xs text-stone-300 shrink-0 tabular-nums">
                {pct}%
              </span>
            </div>
            <div className="h-1.5 sm:h-2 w-full bg-stone-800/80 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-100"
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
