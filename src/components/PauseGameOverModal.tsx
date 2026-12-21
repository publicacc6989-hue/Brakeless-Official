import React from 'react';
import { MapId, RunSummary } from '../game/types';
import {
  GAMEPLAY_CLIP_PRESETS,
  GameplayReplayClip,
  MAX_GAMEPLAY_CLIP_SEC,
  MIN_GAMEPLAY_CLIP_SEC,
  clampGameplayClipDuration,
} from '../game/replayMath';

interface PauseModalProps {
  mapId?: MapId;
  isMultiplayer?: boolean;
  multiplayerRoomName?: string;
  replayClipDurationSec: number;
  onReplayClipDurationChange: (sec: number) => void;
  replayRecordState: 'idle' | 'armed' | 'recording';
  replayRecordElapsedSec: number;
  recordedClip: GameplayReplayClip | null;
  replayActive: boolean;
  montageAvailable?: boolean;
  onArmClipRecord: (durationSec: number) => void;
  onDisarmClipRecord: () => void;
  onStopClipRecord: () => void;
  onPlayReplayFreecam: () => void;
  onPlayReplayMontage: () => void;
  onExitReplay: () => void;
  onClearRecordedClip: () => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnToMenu: () => void;
  onQuitToPortrait: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  mapId = 'mountain',
  isMultiplayer = false,
  multiplayerRoomName,
  replayClipDurationSec,
  onReplayClipDurationChange,
  replayRecordState,
  replayRecordElapsedSec,
  recordedClip,
  replayActive,
  montageAvailable = true,
  onArmClipRecord,
  onDisarmClipRecord,
  onStopClipRecord,
  onPlayReplayFreecam,
  onPlayReplayMontage,
  onExitReplay,
  onClearRecordedClip,
  onResume,
  onRestart,
  onOpenSettings,
  onReturnToMenu,
  onQuitToPortrait,
}) => {
  const isAlleycat = mapId === 'alleycat';
  const isPhilippines = mapId === 'philippines';
  const isLcg3 = mapId === 'lcg3';
  const isCity = mapId === 'city';
  const isSwissAlps = mapId === 'swiss-alps';
  const isDragSprint = mapId === 'drag-sprint';
  const isFreeRoam = isAlleycat || isPhilippines || isLcg3 || isCity || isSwissAlps;
  const isRace = mapId === 'philippines-race';
  const clampedClipDur = clampGameplayClipDuration(replayClipDurationSec);
  const clipMatchesCurrentMap = Boolean(recordedClip && recordedClip.mapId === mapId);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm bg-stone-950 border border-stone-800 rounded-xl p-5 sm:p-6 shadow-2xl text-center max-h-[90dvh] overflow-y-auto"
      >
        <h2 id="pause-title" className="font-display text-2xl font-bold text-stone-100">
          Paused
        </h2>
        <p className="text-xs text-stone-400 mt-1 mb-4">
          {replayActive
            ? 'Freecam replay paused'
            : isMultiplayer
            ? `Multiplayer · New York City${multiplayerRoomName ? ` (${multiplayerRoomName})` : ''}`
            : isAlleycat
            ? 'Manila Alleycat free roam paused'
            : isSwissAlps
            ? 'Swiss Alps open world paused'
            : isLcg3
            ? 'LCG3 Mega World free roam paused'
            : isCity
            ? 'New York City open world paused'
            : isDragSprint
            ? '200m Seaside Drag Sprint paused'
            : isRace
            ? 'Criterium race paused'
            : isPhilippines
            ? 'Philippines free roam paused'
            : 'Mountain pass descent on hold'}
        </p>

        {/* Gameplay Clip Recorder & Freecam Re-Film Section */}
        <div
          data-testid="pause-clip-panel"
          className="mb-4 rounded-xl border border-stone-800 bg-stone-900/75 p-3 text-left space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-display font-bold tracking-wider text-rose-400 uppercase">
              Clip &amp; Re-Film Studio
            </span>
            {replayRecordState === 'recording' ? (
              <span className="text-[10px] font-mono-num font-bold text-rose-400 animate-pulse">
                REC {replayRecordElapsedSec.toFixed(1)}/{clampedClipDur}s
              </span>
            ) : replayRecordState === 'armed' ? (
              <span className="text-[10px] font-mono-num font-bold text-amber-300">
                ARMED · {clampedClipDur}s
              </span>
            ) : (
              <span className="text-[10px] font-mono-num text-stone-400">Max 30s</span>
            )}
          </div>

          {!replayActive && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="clip-duration-slider" className="text-stone-300 font-medium">
                    Record Length
                  </label>
                  <span className="font-mono-num font-bold text-stone-100">
                    {clampedClipDur}s
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="clip-duration-slider"
                    type="range"
                    aria-label="Clip record length seconds"
                    min={MIN_GAMEPLAY_CLIP_SEC}
                    max={MAX_GAMEPLAY_CLIP_SEC}
                    step={1}
                    disabled={replayRecordState === 'recording'}
                    value={clampedClipDur}
                    onChange={(e) => {
                      const next = clampGameplayClipDuration(Number(e.target.value));
                      onReplayClipDurationChange(next);
                      if (replayRecordState === 'armed') {
                        onArmClipRecord(next);
                      }
                    }}
                    className="flex-1 accent-rose-500 cursor-pointer disabled:opacity-50"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    {GAMEPLAY_CLIP_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={replayRecordState === 'recording'}
                        onClick={() => {
                          onReplayClipDurationChange(preset);
                          if (replayRecordState === 'armed') {
                            onArmClipRecord(preset);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num cursor-pointer disabled:opacity-50 ${
                          clampedClipDur === preset
                            ? 'bg-rose-500 border-rose-400 text-white font-bold'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {preset}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {replayRecordState === 'recording' ? (
                <button
                  type="button"
                  data-testid="pause-stop-clip-btn"
                  onClick={onStopClipRecord}
                  className="w-full py-2 min-h-[38px] rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400 text-xs font-display font-bold tracking-wider text-white cursor-pointer"
                >
                  Stop &amp; Save Clip ({replayRecordElapsedSec.toFixed(1)}s)
                </button>
              ) : replayRecordState === 'armed' ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 py-1.5 px-2.5 rounded-lg bg-rose-950/70 border border-rose-500/60 text-[11px] text-rose-200 font-medium">
                    Ready — click <span className="font-bold text-amber-300">Resume Ride</span>, then tap the red <span className="font-bold text-rose-300">REC</span> button on the right.
                  </div>
                  <button
                    type="button"
                    data-testid="pause-disarm-clip-btn"
                    onClick={onDisarmClipRecord}
                    className="px-2.5 py-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-300 cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="pause-arm-clip-btn"
                  onClick={() => onArmClipRecord(clampedClipDur)}
                  className="w-full py-2 min-h-[38px] rounded-lg bg-rose-600/90 hover:bg-rose-500 border border-rose-400/70 text-xs font-display font-bold tracking-wider text-white cursor-pointer transition-colors"
                >
                  Record Gameplay Clip ({clampedClipDur}s)
                </button>
              )}
            </>
          )}

          {recordedClip && (
            <div className="pt-2 border-t border-stone-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-emerald-300">
                  Clip Saved · {recordedClip.durationSec.toFixed(1)}s
                </span>
                <button
                  type="button"
                  onClick={onClearRecordedClip}
                  className="text-[10px] text-stone-400 hover:text-rose-300 cursor-pointer"
                >
                  Clear
                </button>
              </div>
              {clipMatchesCurrentMap ? (
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    data-testid="pause-play-freecam-btn"
                    onClick={onPlayReplayFreecam}
                    className="w-full py-2 min-h-[38px] rounded-lg bg-sky-500/90 hover:bg-sky-400 border border-sky-300 text-xs font-display font-bold tracking-wider text-stone-950 cursor-pointer transition-colors"
                  >
                    Play Recording in Freecam
                  </button>
                  {montageAvailable && (
                    <button
                      type="button"
                      data-testid="pause-refilm-montage-btn"
                      onClick={onPlayReplayMontage}
                      className="w-full py-2 min-h-[38px] rounded-lg bg-amber-400/95 hover:bg-amber-300 border border-amber-300 text-xs font-display font-bold tracking-wider text-stone-950 cursor-pointer transition-colors"
                    >
                      Re-Film with Montage (9:16 / 16:9)
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[10px] text-amber-300">
                  Clip was recorded on another map ({recordedClip.mapId}). Switch to that map to re-film it.
                </p>
              )}
            </div>
          )}

          {replayActive && (
            <button
              type="button"
              data-testid="pause-exit-replay-btn"
              onClick={onExitReplay}
              className="w-full py-2 min-h-[38px] rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-semibold text-stone-100 cursor-pointer"
            >
              Exit Replay to Live Ride
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 min-h-[44px] font-display font-bold text-base text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            {replayActive ? 'Resume Replay' : 'Resume Ride'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer"
          >
            {isFreeRoam || isPhilippines
              ? 'Restart Free Roam'
              : isDragSprint
              ? 'Restart Drag Sprint'
              : isRace
              ? 'Restart Race'
              : 'Restart Descent'}
          </button>
          <button
            type="button"
            onClick={onQuitToPortrait}
            className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-rose-300 hover:text-rose-200 bg-stone-900 hover:bg-rose-950/70 border border-stone-700 hover:border-rose-500/60 rounded-lg transition-colors cursor-pointer"
          >
            Quit (Exit Fullscreen / Portrait)
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-stone-400 hover:text-stone-100 bg-transparent border border-stone-800 rounded-lg transition-colors cursor-pointer"
          >
            {isMultiplayer ? 'Leave Multiplayer Room' : 'Back to Garage'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  summary: RunSummary;
  onRetry: () => void;
  onReturnToMenu: () => void;
  onOpenStats?: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  onRetry,
  onReturnToMenu,
  onOpenStats,
}) => {
  const isDragResult = Boolean(summary.dragWinner);
  const dragWon = summary.dragWinner === 'player';
  const isSwissFinish = summary.reason === 'finish' && summary.finishMapId === 'swiss-alps';
  const isRaceFinish = summary.reason === 'finish' && !isDragResult && !isSwissFinish;
  const rank = summary.raceRank ?? 1;
  const totalRiders = summary.raceTotalRiders ?? 11;

  const dragHeadline =
    summary.dragWinReason === 'false-start-dq'
      ? 'DISQUALIFIED (3 FALSE STARTS)'
      : summary.dragWinReason === 'opponent-false-start-dq'
      ? 'YOU WIN · RIVAL DQ'
      : summary.dragWinReason === 'opponent-left'
      ? 'YOU WIN · RIVAL LEFT'
      : dragWon
      ? '200M DRAG SPRINT WINNER!'
      : 'DEFEATED ON THE STRIP';

  const dragSubline =
    summary.dragWinReason === 'false-start-dq'
      ? `${summary.dragOpponentName ?? 'Rival'} wins automatically after 3 false starts.`
      : summary.dragWinReason === 'opponent-false-start-dq'
      ? `${summary.dragOpponentName ?? 'Rival'} committed 3 false starts.`
      : summary.dragWinReason === 'opponent-left'
      ? `${summary.dragOpponentName ?? 'Rival'} disconnected during the sprint.`
      : `vs ${summary.dragOpponentName ?? 'Rival'} (${
          summary.dragOpponentType === 'player' ? 'Live Player' : 'Bot'
        }) · 200m Seaside Strip`;

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-black/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gameover-title"
        className="w-full max-w-md bg-stone-950 border border-stone-800 rounded-xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <h2
          id="gameover-title"
          className={`font-display text-2xl sm:text-3xl font-bold ${
            isDragResult
              ? dragWon
                ? 'text-emerald-400'
                : 'text-rose-400'
              : isSwissFinish
              ? 'text-emerald-400'
              : isRaceFinish
              ? 'text-amber-400'
              : 'text-rose-400'
          }`}
        >
          {isDragResult
            ? dragHeadline
            : isSwissFinish
            ? 'SCHÖLLENEN PASS FINISHED'
            : isRaceFinish
            ? `P${rank} / ${totalRiders} · RACE FINISHED`
            : 'Wiped Out'}
        </h2>
        <p className="text-sm text-stone-300 mt-1 mb-5">
          {isDragResult
            ? dragSubline
            : isSwissFinish
            ? `Finished the 2,138m Swiss Alps descent (46.6152837°N, 8.5710536°E → 46.5969138°N, 8.5628433°E) in ${(summary.raceTimeSec ?? 0).toFixed(1)}s.`
            : isRaceFinish
            ? `Completed the 3,600m Philippines Criterium in ${(summary.raceTimeSec ?? 0).toFixed(1)}s.`
            : 'Clipped mountain traffic on the descent.'}
        </p>

        {isDragResult ? (
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">Your Time</div>
              <div className="font-display font-mono-num text-xl font-bold text-amber-400 mt-0.5">
                {summary.dragPlayerTimeSec !== null && summary.dragPlayerTimeSec !== undefined
                  ? `${summary.dragPlayerTimeSec.toFixed(2)}s`
                  : summary.dragWinReason === 'false-start-dq'
                  ? 'DQ'
                  : 'DNF'}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">Rival Time</div>
              <div className="font-display font-mono-num text-xl font-bold text-sky-300 mt-0.5">
                {summary.dragOpponentTimeSec !== null && summary.dragOpponentTimeSec !== undefined
                  ? `${summary.dragOpponentTimeSec.toFixed(2)}s`
                  : summary.dragWinReason === 'opponent-false-start-dq'
                  ? 'DQ'
                  : '—'}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">Perfect Strokes</div>
              <div className="font-display font-mono-num text-xl font-bold text-emerald-400 mt-0.5">
                {summary.dragPerfectCount ?? 0}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">False Starts · Top Speed</div>
              <div className="font-display font-mono-num text-xl font-bold text-stone-100 mt-0.5">
                {summary.dragFalseStarts ?? 0}/3 · {summary.topSpeedKmh} km/h
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">{isRaceFinish ? 'Race Rank' : 'Score'}</div>
              <div className="font-display font-mono-num text-xl font-bold text-amber-400 mt-0.5">
                {isRaceFinish ? `P${rank} of ${totalRiders}` : summary.score.toLocaleString()}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">
                {isRaceFinish || isSwissFinish ? 'Finish Time' : 'Best Score'}
              </div>
              <div className="font-display font-mono-num text-xl font-bold text-stone-100 mt-0.5">
                {isRaceFinish || isSwissFinish
                  ? `${(summary.raceTimeSec ?? 0).toFixed(1)}s`
                  : summary.bestScore.toLocaleString()}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">
                {isRaceFinish ? 'Race Score' : 'Distance'}
              </div>
              <div className="font-display font-mono-num text-xl font-bold text-stone-100 mt-0.5">
                {isRaceFinish ? summary.score.toLocaleString() : `${summary.distanceMeters} m`}
              </div>
            </div>
            <div className="bg-stone-900 border border-stone-800 rounded-lg p-3">
              <div className="text-xs text-stone-400">Top Speed · {isRaceFinish || isSwissFinish ? 'Best' : 'Skid Pts'}</div>
              <div className="font-display font-mono-num text-xl font-bold text-stone-100 mt-0.5">
                {summary.topSpeedKmh} km/h ·{' '}
                {isRaceFinish || isSwissFinish
                  ? summary.bestScore.toLocaleString()
                  : summary.skidPoints.toLocaleString()}
              </div>
            </div>
          </div>
        )}

        {((summary.rankPointsEarned ?? 0) > 0 || (summary.cashEarned ?? 0) > 0) && (
          <div className="mb-4 text-xs font-mono-num text-stone-300 flex flex-wrap items-center gap-x-2 gap-y-1">
            {(summary.rankPointsEarned ?? 0) > 0 && (
              <span className="text-amber-400 font-semibold">
                +{summary.rankPointsEarned} RP
              </span>
            )}
            {(summary.cashEarned ?? 0) > 0 && (
              <>
                {(summary.rankPointsEarned ?? 0) > 0 && <span aria-hidden="true">·</span>}
                <span className="text-emerald-300 font-semibold">
                  +₱{(summary.cashEarned ?? 0).toLocaleString()}
                </span>
              </>
            )}
            {(summary.skillPointsEarned ?? 0) > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400 font-semibold">
                  +{summary.skillPointsEarned} Skill Point{(summary.skillPointsEarned ?? 0) > 1 ? 's' : ''}
                </span>
              </>
            )}
            {summary.rankedUp && summary.newRankName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-stone-100 font-semibold">
                  Rank Up: {summary.newRankName}
                </span>
              </>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRetry}
            className="flex-1 py-3 min-h-[44px] font-display font-bold text-base text-stone-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            {isDragResult ? 'Queue Again' : isRaceFinish ? 'Race Again' : 'Try Again'}
          </button>
          {onOpenStats && (
            <button
              type="button"
              onClick={onOpenStats}
              className="py-3 px-4 min-h-[44px] text-sm font-semibold text-emerald-300 bg-stone-900 hover:bg-stone-800 border border-emerald-600/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Rank & Stats
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToMenu}
            className="flex-1 py-3 min-h-[44px] text-sm font-semibold text-stone-200 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-lg transition-colors cursor-pointer"
          >
            Garage Menu
          </button>
        </div>
      </div>
    </div>
  );
};
