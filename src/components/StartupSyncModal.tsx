import React, { useState } from 'react';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';
import type { LocalAssetSyncProgress } from '../game/localAssetCache';

interface StartupSyncModalProps {
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  localSyncProgress?: LocalAssetSyncProgress | null;
  onSync: () => Promise<void>;
}

export const StartupSyncModal: React.FC<StartupSyncModalProps> = ({
  wallpaperId,
  devPublicState,
  localSyncProgress = null,
  onSync,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = useState(() => getRandomArtwork(devPublicState?.customArtworks));

  const hasLiveTotals =
    Boolean(localSyncProgress) && localSyncProgress!.totalItems > 0;

  const pct = syncing
    ? hasLiveTotals
      ? Math.max(
          4,
          Math.min(
            100,
            Math.round(
              (localSyncProgress!.completedItems / Math.max(1, localSyncProgress!.totalItems)) * 100
            )
          )
        )
      : 8
    : 0;

  const statusText =
    localSyncProgress?.message || 'Downloading maps, bikes & meshes to this device…';

  const handleClick = async () => {
    if (syncing) return;
    setErrorMsg(null);
    setSyncing(true);
    try {
      await onSync();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed. Please try again.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      data-testid="startup-sync-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Sync Updates"
      className="fixed inset-0 z-[65] w-screen h-[100dvh] flex items-center justify-center p-6 bg-stone-950 select-none"
    >
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-25 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/85 to-stone-950/90" />
      </div>

      <div className="relative z-10 flex flex-col items-center justify-center gap-4 w-full max-w-sm text-center">
        <button
          type="button"
          data-testid="startup-sync-btn"
          disabled={syncing}
          onClick={() => void handleClick()}
          className="px-8 py-4 min-h-[54px] min-w-[220px] font-display text-base font-bold tracking-wide rounded-xl bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-stone-950 shadow-2xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {syncing ? 'Syncing…' : 'Sync Updates'}
        </button>

        {syncing && (
          <div className="w-full space-y-1.5" data-testid="startup-sync-progress">
            <div className="flex justify-between gap-2 text-xs text-stone-300">
              <span className="truncate text-left">{statusText}</span>
              <span className="font-mono-num text-amber-400 font-semibold shrink-0 tabular-nums">
                {pct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[11px] text-stone-400">
              Saving maps, bikes, parts &amp; meshes to local device storage
            </p>
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-rose-300 bg-rose-950/70 border border-rose-500/50 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
};
