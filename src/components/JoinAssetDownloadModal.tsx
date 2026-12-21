import React from 'react';
import { getArtworkById, getRandomArtwork } from '../game/gameArtworks';
import type { DevPublicState } from '../game/devStudioTypes';
import {
  formatLocalBytes,
  type LocalAssetCacheStats,
  type LocalAssetSyncProgress,
} from '../game/localAssetCache';

export type JoinAssetSyncPhase = 'pending' | 'syncing' | 'ready' | 'error';
export type JoinCloudSyncState = 'idle' | 'syncing' | 'synced' | 'local' | 'error';

interface JoinAssetDownloadModalProps {
  phase: JoinAssetSyncPhase;
  mode?: 'join' | 'return';
  cloudSyncState?: JoinCloudSyncState;
  cloudSyncLabel?: string;
  progress: LocalAssetSyncProgress | null;
  cacheStats: LocalAssetCacheStats | null;
  errorMessage: string | null;
  wallpaperId?: string;
  devPublicState?: DevPublicState | null;
  onRetry: () => void;
  onContinueOffline: () => void;
  onEnterGame: () => void;
}

export const JoinAssetDownloadModal: React.FC<JoinAssetDownloadModalProps> = ({
  phase,
  mode = 'join',
  cloudSyncState = 'idle',
  cloudSyncLabel,
  progress,
  cacheStats,
  errorMessage,
  wallpaperId,
  devPublicState,
  onRetry,
  onContinueOffline,
  onEnterGame,
}) => {
  const currentArtwork = getArtworkById(wallpaperId, devPublicState?.customArtworks);
  const [bgArt] = React.useState(() => getRandomArtwork(devPublicState?.customArtworks));
  const isReturnMode = mode === 'return';

  const stage =
    phase === 'error'
      ? 'error'
      : phase === 'ready'
        ? 'up-to-date'
        : progress?.stage === 'downloading'
          ? 'downloading'
          : 'checking';

  const totalItems = Math.max(0, progress?.totalItems ?? 0);
  const completedItems = Math.min(totalItems, Math.max(0, progress?.completedItems ?? 0));
  const pct =
    stage === 'up-to-date'
      ? 100
      : totalItems > 0
        ? Math.max(6, Math.min(99, Math.round((completedItems / totalItems) * 100)))
        : stage === 'downloading'
          ? 45
          : 15;

  const badgeText =
    stage === 'downloading'
      ? 'Downloading'
      : stage === 'checking'
        ? isReturnMode
          ? 'Verifying'
          : 'Checking'
        : stage === 'error'
          ? 'Sync Error'
          : isReturnMode
            ? 'Persisted'
            : 'Saved Locally';

  const badgeClass =
    stage === 'downloading' || stage === 'checking'
      ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
      : stage === 'error'
        ? 'bg-red-500/15 border-red-500/50 text-red-300'
        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';

  const statusMessage =
    phase === 'error'
      ? errorMessage || 'Could not finish downloading uploaded meshes.'
      : phase === 'ready'
        ? isReturnMode
          ? 'Downloaded meshes verified & progress persisted on this device.'
          : progress?.message || 'All uploaded bikes, meshes, and world assets are saved locally.'
        : isReturnMode
          ? progress?.message || 'Verifying cached meshes and saving your progress…'
          : progress?.message || 'Checking cloud bikes, wheelsets, and GLB/OBJ meshes…';

  const cloudBadgeClass =
    cloudSyncState === 'synced'
      ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10'
      : cloudSyncState === 'syncing'
        ? 'text-amber-300 border-amber-400/40 bg-amber-400/10'
        : cloudSyncState === 'error'
          ? 'text-rose-300 border-rose-500/40 bg-rose-500/10'
          : 'text-stone-300 border-stone-700 bg-stone-950/70';

  const cloudText =
    cloudSyncLabel ||
    (cloudSyncState === 'synced'
      ? 'Cloud save synced'
      : cloudSyncState === 'syncing'
        ? 'Auto-syncing progress to cloud…'
        : cloudSyncState === 'error'
          ? 'Cloud sync offline — saved locally for retry'
          : 'Progress saved locally on this device');

  return (
    <div
      data-testid="join-asset-download-modal"
      data-sync-mode={mode}
      role="dialog"
      aria-modal="true"
      aria-label={isReturnMode ? 'Persisting Data and Meshes' : 'Downloading Game Assets'}
      className="fixed inset-0 z-[65] w-screen h-[100dvh] overflow-y-auto flex items-center justify-center p-4 sm:p-8 bg-stone-950 select-none"
    >
      {/* Full-bleed artwork background */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={currentArtwork.path || bgArt.path}
          alt=""
          className="w-full h-full object-cover object-center opacity-25 scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/85 to-stone-950/90" />
      </div>

      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-stone-950/95 border border-stone-800 shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono-num font-bold uppercase tracking-[0.2em] text-amber-400">
              {isReturnMode ? 'RETURNING TO GARAGE' : 'SESSION ASSET & CLOUD SYNC'}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-stone-100 mt-0.5">
              {isReturnMode ? 'Persisting Data & Meshes' : 'Local Bike & Mesh Storage'}
            </h2>
          </div>
          <span
            data-testid="join-sync-stage-badge"
            className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide border ${badgeClass}`}
          >
            {badgeText}
          </span>
        </div>

        <p className="text-xs text-stone-400 leading-relaxed">
          {isReturnMode
            ? 'Saving your latest progress and reloading your cached bikes, GLB/OBJ meshes, and rider assets from local storage.'
            : 'Uploaded bikes, wheelsets, GLB/OBJ meshes, sky HDRIs, and rider assets are downloaded locally while your progress auto-syncs to the cloud.'}
        </p>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                data-testid="join-sync-status-msg"
                className="text-stone-200 font-medium truncate"
              >
                {statusMessage}
              </span>
              <span className="font-mono-num text-amber-400 font-semibold shrink-0">
                {totalItems > 0 ? `${completedItems}/${totalItems}` : `${pct}%`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  stage === 'up-to-date'
                    ? 'bg-emerald-400'
                    : stage === 'error'
                      ? 'bg-red-500'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {progress && progress.downloadedBytes > 0 && (
              <div className="text-[11px] text-stone-400 font-mono-num">
                Downloaded this session: {formatLocalBytes(progress.downloadedBytes)}
              </div>
            )}
          </div>

          <div
            data-testid="join-cloud-sync-row"
            className={`px-3 py-2 rounded-lg border text-[11px] font-medium flex items-center justify-between gap-2 ${cloudBadgeClass}`}
          >
            <span className="truncate">{cloudText}</span>
            <span className="font-mono-num text-[10px] uppercase tracking-wider shrink-0 opacity-85">
              {cloudSyncState === 'synced'
                ? 'Synced'
                : cloudSyncState === 'syncing'
                  ? 'Syncing'
                  : cloudSyncState === 'error'
                    ? 'Queued'
                    : 'Local'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
              <div className="text-[11px] text-stone-400">Cloud Items Saved</div>
              <div
                data-testid="join-sync-item-count"
                className="font-mono-num text-lg font-bold text-stone-100 mt-0.5"
              >
                {cacheStats?.itemCount ?? 0}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
              <div className="text-[11px] text-stone-400">Cached GLB/OBJ</div>
              <div
                data-testid="join-sync-blob-count"
                className="font-mono-num text-lg font-bold text-stone-100 mt-0.5"
              >
                {cacheStats?.blobCount ?? 0}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-stone-950/80 border border-stone-800">
              <div className="text-[11px] text-stone-400">Device Space Used</div>
              <div
                data-testid="join-sync-total-bytes"
                className="font-mono-num text-lg font-bold text-amber-400 mt-0.5"
              >
                {formatLocalBytes(cacheStats?.totalBytes ?? 0)}
              </div>
            </div>
          </div>
        </div>

        {phase === 'error' && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-testid="join-sync-retry-btn"
              onClick={onRetry}
              className="flex-1 px-4 py-2.5 min-h-[42px] text-xs font-bold rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors cursor-pointer"
            >
              Retry Download
            </button>
            <button
              type="button"
              data-testid="join-sync-offline-btn"
              onClick={onContinueOffline}
              className="flex-1 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 transition-colors cursor-pointer"
            >
              Continue Offline
            </button>
          </div>
        )}

        {phase === 'ready' && (
          <button
            type="button"
            data-testid="join-sync-enter-btn"
            onClick={onEnterGame}
            className="w-full px-4 py-2.5 min-h-[42px] text-xs font-bold uppercase tracking-wider rounded-lg bg-emerald-400 hover:bg-emerald-300 text-stone-950 transition-colors cursor-pointer"
          >
            {isReturnMode ? 'Back to Garage' : 'Enter Garage'}
          </button>
        )}
      </div>
    </div>
  );
};
