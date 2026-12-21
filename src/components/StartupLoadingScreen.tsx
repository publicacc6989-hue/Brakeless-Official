import React from 'react';
import { BikeAssetLoadingSnapshot } from '../game/bikeLoading';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';

interface StartupLoadingScreenProps {
  engineReady: boolean;
  bikeSnapshot: BikeAssetLoadingSnapshot;
  progress01: number;
  statusText: string;
  errorMessage: string | null;
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  onRetry: () => void;
}

export const StartupLoadingScreen: React.FC<StartupLoadingScreenProps> = ({
  engineReady,
  bikeSnapshot,
  progress01,
  statusText,
  errorMessage,
  wallpaperId,
  devPublicState,
  onRetry,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress01 * 100)));
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = React.useState(() => getRandomArtwork(devPublicState?.customArtworks));

  return (
    <div
      data-testid="startup-loading-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Loading BRAKELESS"
      className="fixed inset-0 z-[70] w-screen h-screen overflow-hidden flex flex-col justify-between bg-stone-950 select-none"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-50 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/60 to-stone-950/75" />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/85 via-stone-950/20 to-stone-950/70" />
      </div>

      {/* Top edge bar */}
      <div className="relative z-10 flex items-start justify-between gap-4 px-5 sm:px-10 lg:px-14 pt-5 sm:pt-9 lg:pt-12">
        <div className="flex items-center gap-3.5 min-w-0">
          <svg
            viewBox="0 0 48 48"
            className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 drop-shadow-md"
            aria-hidden="true"
          >
            <circle cx="24" cy="24" r="21" fill="#1c1917" stroke="#f59e0b" strokeWidth="2.5" />
            <circle
              cx="24"
              cy="24"
              r="14"
              fill="none"
              stroke="#e7e5e4"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <circle cx="24" cy="24" r="5" fill="#f59e0b" />
            <path
              d="M24 9 L24 19 M24 29 L24 39 M11 16.5 L19.5 21.5 M28.5 26.5 L37 31.5 M37 16.5 L28.5 21.5 M19.5 26.5 L11 31.5"
              stroke="#e7e5e4"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-xs font-mono-num font-bold uppercase tracking-[0.22em] text-amber-400">
              INITIALIZING SESSION
            </div>
            <p className="text-xs sm:text-sm font-medium text-stone-300 mt-0.5 truncate">
              3D Fixed-Gear &amp; MTB Downhill
            </p>
          </div>
        </div>

        <div className="font-display font-mono-num text-3xl sm:text-5xl font-bold text-amber-400 shrink-0 tabular-nums leading-none">
          {pct}%
        </div>
      </div>

      {/* Bottom edge content */}
      <div className="relative z-10 px-5 sm:px-10 lg:px-14 pb-6 sm:pb-10 lg:pb-12 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="min-w-0">
            <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-stone-100 leading-none">
              BRAKELESS
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 mt-2 max-w-xl">
              {currentArtwork.subtitle || 'Preparing framesets, drivetrain, and workshop renderer.'}
            </p>
          </div>

          <div className="w-full lg:w-80 xl:w-96 max-h-[34vh] overflow-y-auto border-t border-stone-700/70 divide-y divide-stone-800/70 pr-1">
            <div className="flex items-center justify-between gap-3 py-1.5 text-[11px] sm:text-xs">
              <span className={engineReady ? 'text-stone-300' : 'text-stone-100 font-medium'}>
                3D Workshop &amp; Renderer
              </span>
              <span
                className={`font-mono-num text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                  engineReady ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {engineReady ? 'Ready' : 'Loading'}
              </span>
            </div>

            {bikeSnapshot.items.map((item) => (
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
                    item.loaded ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {item.loaded ? 'Loaded' : 'Loading'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {errorMessage ? (
          <div
            data-testid="startup-loading-error"
            className="border-t border-rose-500/70 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="text-xs font-display font-bold text-rose-300 uppercase tracking-wider">
                Asset Load Failed
              </div>
              <p className="text-xs sm:text-sm text-rose-100 mt-1 break-words">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 min-h-[44px] py-2.5 px-6 bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
            >
              Retry Load
            </button>
          </div>
        ) : (
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-medium text-stone-200">
              <span data-testid="startup-loading-status" className="truncate">
                {statusText}
              </span>
              <span className="font-mono-num text-xs text-stone-300 shrink-0 tabular-nums">
                {pct}%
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
