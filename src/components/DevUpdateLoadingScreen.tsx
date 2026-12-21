import React, { useEffect, useState } from 'react';
import { formatVersionBadge } from '../game/devStudioMath';
import { DEV_UPDATE_LOADING_MIN_MS, type DevPublicState } from '../game/devStudioTypes';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';

interface DevUpdateLoadingScreenProps {
  untilMs: number;
  totalDurationMs: number;
  currentVersion: string;
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
}

export const DevUpdateLoadingScreen: React.FC<DevUpdateLoadingScreenProps> = ({
  untilMs,
  totalDurationMs,
  currentVersion,
  wallpaperId,
  devPublicState,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = useState(() => getRandomArtwork(devPublicState?.customArtworks));

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const remainingMs = Math.max(0, untilMs - nowMs);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const safeDuration = Math.max(DEV_UPDATE_LOADING_MIN_MS, totalDurationMs);
  const elapsedMs = Math.max(0, safeDuration - remainingMs);
  const progress01 = Math.max(0.02, Math.min(1, elapsedMs / safeDuration));
  const pct = Math.round(progress01 * 100);

  return (
    <div
      data-testid="dev-update-loading-screen"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] w-screen h-screen overflow-hidden flex flex-col justify-between bg-stone-950 select-none"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-40 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/65 to-stone-950/85" />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/90 via-stone-950/30 to-stone-950/70" />
      </div>

      {/* Top edge bar */}
      <div className="relative z-10 flex items-start justify-between gap-4 px-5 sm:px-10 lg:px-14 pt-5 sm:pt-9 lg:pt-12">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] sm:text-xs font-mono-num font-bold uppercase tracking-[0.22em] text-amber-400">
            <span>LIVE GAME PATCH</span>
            <span>·</span>
            <span>{formatVersionBadge(currentVersion)}</span>
          </div>
          <p className="text-xs sm:text-sm font-mono-num text-stone-300 mt-1 tabular-nums">
            Returning automatically in {remainingSec}s
          </p>
        </div>

        <div className="font-display font-mono-num text-3xl sm:text-5xl font-bold text-amber-400 shrink-0 tabular-nums leading-none">
          {pct}%
        </div>
      </div>

      {/* Bottom edge content */}
      <div className="relative z-10 px-5 sm:px-10 lg:px-14 pb-6 sm:pb-10 lg:pb-12 space-y-5">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold text-stone-100 tracking-tight leading-none">
            Dev has updated the game
          </h2>
          <p className="text-xs sm:text-base text-stone-300 mt-3 leading-relaxed">
            All active sessions were safely returned to reload bikes, parts, and updated feature availability.
          </p>
        </div>

        <div className="w-full space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs sm:text-sm font-mono-num">
            <span className="text-stone-200 truncate">Applying game configuration…</span>
            <span className="text-amber-300 font-bold shrink-0 tabular-nums">
              {pct}% ({remainingSec}s)
            </span>
          </div>
          <div className="w-full h-1.5 sm:h-2 bg-stone-800/80 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-[width] duration-150 ease-linear"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
