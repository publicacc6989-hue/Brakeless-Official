import React, { useEffect, useRef, useState } from 'react';
import {
  computeRemainingCountdownSec,
  type MaintenanceHoldState,
} from '../game/maintenanceTypes';
import type { DevPublicState, DevStudioState } from '../game/devStudioTypes';

interface DevStudioBadTabProps {
  authToken: string;
  secondCode: string;
  maintenanceState: MaintenanceHoldState;
  cloudAdminConnected: boolean;
  onMaintenanceStateChange: (next: MaintenanceHoldState) => void;
  onStudioDataReplaced: (studioState: DevStudioState, publicState: DevPublicState) => void;
  onWipeCloudMeshes?: () => Promise<{ deletedItems: number } | null>;
  onClearLocalCache?: () => Promise<void>;
  onPlayersChanged?: () => void;
}

type ConfirmAction = null | 'reset-meshes' | 'wipe-players';

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DevStudioBadTab: React.FC<DevStudioBadTabProps> = ({
  authToken,
  secondCode,
  maintenanceState,
  cloudAdminConnected,
  onMaintenanceStateChange,
  onStudioDataReplaced,
  onWipeCloudMeshes,
  onClearLocalCache,
  onPlayersChanged,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [confirmText, setConfirmText] = useState('');
  const [remainingSec, setRemainingSec] = useState(() =>
    computeRemainingCountdownSec(maintenanceState, Date.now())
  );

  const playerImportRef = useRef<HTMLInputElement | null>(null);
  const meshImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (maintenanceState.phase !== 'countdown' || !maintenanceState.countdownEndsAt) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      setRemainingSec(computeRemainingCountdownSec(maintenanceState, Date.now()));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [maintenanceState]);

  const devHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
    'x-dev-passcode': secondCode,
  };

  const handleResetAllUploadedMeshes = async () => {
    setBusyAction('reset-meshes');
    setStatusMessage(null);
    try {
      const res = await fetch('/api/dev/bad/reset-meshes', {
        method: 'POST',
        headers: devHeaders,
        body: JSON.stringify({
          reason: 'Reloading uploaded bike meshes and assets. Please wait…',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to reset uploaded meshes.');

      let cloudNote = '';
      if (cloudAdminConnected && onWipeCloudMeshes) {
        try {
          const cloudRes = await onWipeCloudMeshes();
          if (cloudRes) {
            cloudNote = ` (${cloudRes.deletedItems} cloud item${cloudRes.deletedItems === 1 ? '' : 's'} cleared)`;
          }
        } catch (err) {
          cloudNote = ` (Cloud wipe failed: ${err instanceof Error ? err.message : 'unknown error'})`;
        }
      }

      if (onClearLocalCache) {
        await onClearLocalCache();
      }
      if (data.maintenanceState) {
        onMaintenanceStateChange(data.maintenanceState);
      }
      if (data.studioState && data.publicState) {
        onStudioDataReplaced(data.studioState, data.publicState);
      }
      setConfirmAction(null);
      setConfirmText('');
      setStatusMessage({
        kind: 'ok',
        text: `All uploaded meshes wiped${cloudNote}. Players are now on the waiting screen until you start the 30s resume countdown.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Mesh reset failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartResumeCountdown = async () => {
    setBusyAction('resume-countdown');
    setStatusMessage(null);
    try {
      const res = await fetch('/api/dev/bad/start-resume-countdown', {
        method: 'POST',
        headers: devHeaders,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to start resume countdown.');
      if (data.maintenanceState) {
        onMaintenanceStateChange(data.maintenanceState);
      }
      setStatusMessage({
        kind: 'ok',
        text: '30-second resume countdown started for all players.',
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to start countdown.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleWipeAllPlayers = async () => {
    setBusyAction('wipe-players');
    setStatusMessage(null);
    try {
      const res = await fetch('/api/dev/bad/wipe-players', {
        method: 'POST',
        headers: devHeaders,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to wipe player data.');
      if (data.studioState && data.publicState) {
        onStudioDataReplaced(data.studioState, data.publicState);
      }
      onPlayersChanged?.();
      setConfirmAction(null);
      setConfirmText('');
      setStatusMessage({
        kind: 'ok',
        text: `Wiped ${data.deletedCount ?? 0} player account${data.deletedCount === 1 ? '' : 's'}, money, and leaderboards. Developer account preserved.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Player wipe failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPlayers = async () => {
    setBusyAction('export-players');
    setStatusMessage(null);
    try {
      const res = await fetch('/api/dev/bad/export-players', {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'x-dev-passcode': secondCode,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to export player data.');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      downloadJsonFile(`brakeless-player-data-${stamp}.json`, data);
      setStatusMessage({
        kind: 'ok',
        text: `Exported ${Array.isArray(data.accounts) ? data.accounts.length : 0} player record(s).`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportPlayersFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction('import-players');
    setStatusMessage(null);
    try {
      const parsed = JSON.parse(await file.text()) as { accounts?: unknown };
      const accounts = Array.isArray(parsed) ? parsed : parsed?.accounts;
      if (!Array.isArray(accounts)) {
        throw new Error('Invalid player backup JSON file.');
      }
      const res = await fetch('/api/dev/bad/import-players', {
        method: 'POST',
        headers: devHeaders,
        body: JSON.stringify({ accounts }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to import player data.');
      if (data.studioState && data.publicState) {
        onStudioDataReplaced(data.studioState, data.publicState);
      }
      onPlayersChanged?.();
      setStatusMessage({
        kind: 'ok',
        text: `Imported ${data.importedCount ?? 0} player record(s) (${data.createdCount ?? 0} created, ${data.updatedCount ?? 0} updated).`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Player import failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportMeshes = async () => {
    setBusyAction('export-meshes');
    setStatusMessage(null);
    try {
      const res = await fetch('/api/dev/bad/export-meshes', {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'x-dev-passcode': secondCode,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to export uploaded meshes.');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      downloadJsonFile(`brakeless-uploaded-meshes-${stamp}.json`, data);
      setStatusMessage({
        kind: 'ok',
        text: `Exported ${data.customBikes?.length ?? 0} bike(s), ${data.customWheelsets?.length ?? 0} wheelset(s), and ${data.customParts?.length ?? 0} part(s) with embedded mesh data.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Mesh export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportMeshesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction('import-meshes');
    setStatusMessage(null);
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const res = await fetch('/api/dev/bad/import-meshes', {
        method: 'POST',
        headers: devHeaders,
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to import uploaded meshes.');
      if (data.studioState && data.publicState) {
        onStudioDataReplaced(data.studioState, data.publicState);
      }
      setStatusMessage({
        kind: 'ok',
        text: `Imported ${data.importedBikes ?? 0} bike(s), ${data.importedWheelsets ?? 0} wheelset(s), and ${data.importedParts ?? 0} part(s) locally. Click "Start 30s Resume Countdown" when ready.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Mesh import failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const expectedWord = confirmAction === 'reset-meshes' ? 'RESET' : 'WIPE';
  const isHoldActive = maintenanceState.active;
  const isCountdown = isHoldActive && maintenanceState.phase === 'countdown';

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-stone-950 text-stone-100 space-y-5">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/70 space-y-1">
          <div className="text-xs font-bold uppercase tracking-widest text-red-400">
            Danger Zone · Admin Only
          </div>
          <h2 className="text-xl font-bold text-red-100">
            Destructive Resets &amp; Offline Backups
          </h2>
          <p className="text-xs text-red-200/80">
            Everything here works locally first so you do not have to rely on cloud storage.
          </p>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs font-medium ${
              statusMessage.kind === 'ok'
                ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                : 'bg-red-950/70 border-red-500/70 text-red-200'
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {/* Maintenance Hold Control */}
        <section className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-stone-100">
                Player Waiting Screen Control
              </div>
              <p className="text-xs text-stone-400 mt-0.5">
                {isCountdown
                  ? `30s countdown running — players resume in ${remainingSec}s.`
                  : isHoldActive
                    ? 'Non-admin players are currently on the waiting screen (no countdown yet). Your admin session stays unlocked so you can import your save file.'
                    : 'No maintenance hold active. Players can ride normally.'}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold uppercase border ${
                isCountdown
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : isHoldActive
                    ? 'bg-red-600/30 border-red-500 text-red-200 animate-pulse'
                    : 'bg-stone-800 border-stone-700 text-stone-400'
              }`}
            >
              {isCountdown ? `Resuming ${remainingSec}s` : isHoldActive ? 'Hold Active' : 'Normal'}
            </span>
          </div>

          <button
            type="button"
            data-testid="bad-start-resume-countdown-btn"
            disabled={!isHoldActive || isCountdown || busyAction !== null}
            onClick={handleStartResumeCountdown}
            className="px-4 py-2.5 min-h-[42px] text-xs font-bold rounded-lg bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busyAction === 'resume-countdown'
              ? 'Starting Countdown…'
              : isCountdown
                ? `Countdown Active (${remainingSec}s)`
                : 'Start 30s Resume Countdown'}
          </button>
        </section>

        {/* Destructive Reset Buttons */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-red-950/30 border border-red-500/50 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-bold text-red-200">
                Reset All Uploaded Meshes
              </div>
              <p className="text-xs text-red-200/75 leading-relaxed">
                Deletes ONLY uploaded bikes, parts, wheelsets, HDRIs, and artworks from server,
                cloud{cloudAdminConnected ? ' (connected)' : ''}, and every player&apos;s phone
                cache. Immediately holds non-admin players on a waiting screen until you start the
                30s countdown.
              </p>
            </div>
            <button
              type="button"
              data-testid="bad-reset-meshes-btn"
              disabled={busyAction !== null}
              onClick={() => {
                setConfirmAction('reset-meshes');
                setConfirmText('');
              }}
              className="px-4 py-2.5 min-h-[42px] text-xs font-bold rounded-lg bg-red-600 hover:bg-red-500 text-white cursor-pointer disabled:opacity-50"
            >
              Reset Uploaded Meshes &amp; Hold Players
            </button>
          </div>

          <div className="p-4 rounded-xl bg-red-950/30 border border-red-500/50 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-bold text-red-200">
                Wipe All Player Data
              </div>
              <p className="text-xs text-red-200/75 leading-relaxed">
                Permanently deletes all non-admin player accounts, money/pesos, progression, and
                leaderboards. Your developer account stays intact so you remain logged in.
              </p>
            </div>
            <button
              type="button"
              data-testid="bad-wipe-players-btn"
              disabled={busyAction !== null}
              onClick={() => {
                setConfirmAction('wipe-players');
                setConfirmText('');
              }}
              className="px-4 py-2.5 min-h-[42px] text-xs font-bold rounded-lg bg-red-700 hover:bg-red-600 text-white cursor-pointer disabled:opacity-50"
            >
              Wipe All Player Data &amp; Leaderboards
            </button>
          </div>
        </section>

        {/* Export / Import Backups (Local / Offline-First) */}
        <section className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3">
          <div>
            <div className="text-sm font-bold text-stone-100">
              Offline Backups (Export &amp; Import)
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Save and restore everything as standalone JSON files without relying on cloud storage.
            </p>
          </div>

          <input
            ref={playerImportRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportPlayersFile}
            className="hidden"
          />
          <input
            ref={meshImportRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportMeshesFile}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="bad-export-players-btn"
              disabled={busyAction !== null}
              onClick={handleExportPlayers}
              className="px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'export-players' ? 'Exporting…' : 'Export Player Data (.json)'}
            </button>
            <button
              type="button"
              data-testid="bad-import-players-btn"
              disabled={busyAction !== null}
              onClick={() => playerImportRef.current?.click()}
              className="px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-amber-500/50 text-amber-200 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'import-players' ? 'Importing…' : 'Import Player Data (.json)'}
            </button>
            <button
              type="button"
              data-testid="bad-export-meshes-btn"
              disabled={busyAction !== null}
              onClick={handleExportMeshes}
              className="px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'export-meshes'
                ? 'Exporting Meshes…'
                : 'Export Uploaded Meshes / Bikes (.json)'}
            </button>
            <button
              type="button"
              data-testid="bad-import-meshes-btn"
              disabled={busyAction !== null}
              onClick={() => meshImportRef.current?.click()}
              className="px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 border border-amber-500/50 text-amber-200 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'import-meshes'
                ? 'Importing Meshes…'
                : 'Import Uploaded Meshes / Bikes (.json)'}
            </button>
          </div>
        </section>
      </div>

      {/* Inline typed confirmation dialog */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
        >
          <div className="w-full max-w-sm rounded-xl bg-stone-900 border border-red-500/80 p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-red-200">
                {confirmAction === 'reset-meshes'
                  ? 'Confirm Uploaded Mesh Reset'
                  : 'Confirm Full Player Data Wipe'}
              </h3>
              <p className="text-xs text-stone-300">
                Type <span className="font-mono-num font-bold text-red-300">{expectedWord}</span>{' '}
                below to confirm this action.
              </p>
            </div>
            <input
              type="text"
              autoFocus
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={`Type ${expectedWord}`}
              className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-sm text-stone-100 focus:outline-none focus:border-red-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmAction(null);
                  setConfirmText('');
                }}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmText.trim().toUpperCase() !== expectedWord || busyAction !== null}
                onClick={() =>
                  confirmAction === 'reset-meshes'
                    ? void handleResetAllUploadedMeshes()
                    : void handleWipeAllPlayers()
                }
                className="px-4 py-2 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white cursor-pointer disabled:cursor-not-allowed"
              >
                {busyAction ? 'Working…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
