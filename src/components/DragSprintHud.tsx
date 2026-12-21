import React from 'react';
import { DRAG_SPRINT_DISTANCE_METERS, DragStrokeSide } from '../game/dragSprintMath';
import { HudTelemetry } from '../game/types';

interface DragSprintHudProps {
  telemetry: HudTelemetry;
  onDragAction: (side: DragStrokeSide | 'any') => void;
}

export const DragSprintHud: React.FC<DragSprintHudProps> = ({
  telemetry,
  onDragAction,
}) => {
  const stage = telemetry.dragStage ?? 'countdown';
  const countdownSec = telemetry.dragCountdownSec ?? 0;
  const falseStarts = telemetry.dragFalseStarts ?? 0;
  const maxFalseStarts = telemetry.dragMaxFalseStarts ?? 3;
  const playerDist = telemetry.dragPlayerDistMeters ?? 0;
  const rivalDist = telemetry.dragOpponentDistMeters ?? 0;
  const rivalName = telemetry.dragOpponentName || 'Keirin Rival Bot';
  const isLivePlayer = telemetry.dragOpponentType === 'player';
  const promptSide = telemetry.dragPromptSide ?? null;
  const promptProgress = Math.max(0, Math.min(1, telemetry.dragPromptProgress01 ?? 0));
  const judgment = telemetry.dragLastJudgment ?? null;
  const penaltyBanner = telemetry.dragPenaltyBannerText ?? '';

  const playerPct = Math.min(100, (playerDist / DRAG_SPRINT_DISTANCE_METERS) * 100);
  const rivalPct = Math.min(100, (rivalDist / DRAG_SPRINT_DISTANCE_METERS) * 100);
  const gapMeters = playerDist - rivalDist;
  const gapLabel =
    Math.abs(gapMeters) < 0.15
      ? 'EVEN'
      : `${gapMeters > 0 ? '+' : ''}${gapMeters.toFixed(1)}m`;

  const isInPerfectZone = promptProgress >= 0.61 && promptProgress <= 0.87;
  const isInGoodZone = promptProgress >= 0.42 && promptProgress <= 0.99;

  // Timing ring radius converges smoothly from outer r=54 down onto target r=33 at progress ~0.74
  const ringRadius = Math.max(20, 56 - promptProgress * 30);

  return (
    <div className="fixed inset-x-0 top-14 sm:top-5 bottom-0 z-10 pointer-events-none flex flex-col justify-between items-center px-3 pb-4 sm:pb-6">
      {/* Top-Center 200m Drag Strip Duel Bar */}
      <div className="w-full max-w-md bg-stone-950/90 border border-stone-800 rounded-xl px-3 py-2 shadow-xl">
        <div className="flex items-center justify-between text-[11px] font-mono-num mb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-bold text-amber-400">200M DUEL</span>
            <span aria-hidden="true" className="text-stone-600">·</span>
            <span
              className={`font-semibold truncate max-w-[140px] ${
                isLivePlayer ? 'text-emerald-300' : 'text-stone-300'
              }`}
            >
              vs {rivalName} ({isLivePlayer ? 'PVP' : 'BOT'})
            </span>
          </div>
          <span
            className={`font-bold ${
              falseStarts >= 2
                ? 'text-rose-400'
                : falseStarts >= 1
                ? 'text-amber-300'
                : 'text-stone-400'
            }`}
          >
            Penalties {falseStarts}/{maxFalseStarts}
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="w-10 text-[10px] font-bold text-amber-400 shrink-0">YOU</span>
            <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-75"
                style={{ width: `${playerPct}%` }}
              />
            </div>
            <span className="w-12 text-right text-[10px] font-mono-num text-stone-200 shrink-0">
              {playerDist.toFixed(0)}m
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-10 text-[10px] font-bold text-sky-300 shrink-0">RIVAL</span>
            <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-[width] duration-75"
                style={{ width: `${rivalPct}%` }}
              />
            </div>
            <span className="w-12 text-right text-[10px] font-mono-num text-stone-300 shrink-0">
              {gapLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Center Countdown, Penalty Banner & Stroke Judgment Callout */}
      <div className="flex flex-col items-center justify-center gap-2 my-auto">
        {penaltyBanner && (
          <div className="px-4 py-1.5 rounded-lg bg-rose-600 border border-rose-300 text-white font-display text-xs sm:text-sm font-bold tracking-wider shadow-2xl">
            {penaltyBanner}
          </div>
        )}

        {stage === 'countdown' && (
          <div className="bg-stone-950/88 border border-amber-400/80 rounded-2xl px-7 py-4 text-center shadow-2xl">
            <div className="font-display font-mono-num text-5xl sm:text-6xl font-bold text-amber-400 leading-none">
              {Math.max(1, Math.ceil(countdownSec))}
            </div>
            <div className="text-[11px] sm:text-xs font-semibold text-stone-300 mt-1.5">
              Hold steady — don&apos;t launch before GO!
            </div>
          </div>
        )}

        {stage === 'launch' && (
          <div className="bg-emerald-500 border-2 border-emerald-200 rounded-2xl px-8 py-3 text-center shadow-2xl animate-pulse">
            <div className="font-display text-4xl sm:text-5xl font-bold text-stone-950 leading-none">
              GO!
            </div>
            <div className="text-xs font-bold text-stone-950 mt-1">
              HIT LAUNCH NOW!
            </div>
          </div>
        )}

        {judgment && stage === 'racing' && (
          <div
            className={`px-4 py-1 rounded-lg border font-display text-sm sm:text-base font-bold tracking-wider shadow-xl ${
              judgment === 'perfect'
                ? 'bg-emerald-400 border-emerald-200 text-stone-950'
                : judgment === 'good'
                ? 'bg-amber-400 border-amber-200 text-stone-950'
                : 'bg-rose-600 border-rose-300 text-white'
            }`}
          >
            {judgment === 'perfect'
              ? `PERFECT!${(telemetry.dragStreak ?? 0) >= 2 ? ` ×${telemetry.dragStreak}` : ''}`
              : judgment === 'good'
              ? 'GOOD STROKE'
              : 'MISSED STROKE!'}
          </div>
        )}
      </div>

      {/* Bottom Interactive Minigame Timing Pad */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        {(stage === 'countdown' || stage === 'launch') && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onDragAction('any');
            }}
            className={`min-w-[180px] sm:min-w-[220px] min-h-[60px] px-8 py-3 rounded-2xl border-2 font-display font-bold text-lg sm:text-xl tracking-wide shadow-2xl transition-transform active:scale-95 select-none touch-none cursor-pointer ${
              stage === 'launch'
                ? 'bg-emerald-400 border-emerald-200 text-stone-950 hover:bg-emerald-300'
                : 'bg-stone-950/92 border-amber-400/75 text-amber-300 hover:bg-stone-900'
            }`}
          >
            {stage === 'launch' ? 'LAUNCH! [SPACE]' : 'LAUNCH [WAIT FOR GO]'}
          </button>
        )}

        {stage === 'racing' && (
          <div className="flex items-center gap-4 sm:gap-8">
            {(['left', 'right'] as const).map((side) => {
              const isActive = promptSide === side;
              const isLeft = side === 'left';
              return (
                <button
                  key={side}
                  type="button"
                  aria-label={`${isLeft ? 'Left' : 'Right'} pedal stroke`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onDragAction(side);
                  }}
                  className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center border-2 shadow-2xl transition-all select-none touch-none cursor-pointer active:scale-95 ${
                    isActive
                      ? isInPerfectZone
                        ? 'bg-emerald-500/95 border-emerald-200 text-stone-950 scale-105'
                        : isInGoodZone
                        ? 'bg-amber-400/95 border-amber-200 text-stone-950'
                        : 'bg-stone-900/95 border-amber-400 text-stone-100'
                      : 'bg-stone-950/75 border-stone-800 text-stone-500'
                  }`}
                >
                  {isActive && (
                    <svg
                      viewBox="0 0 120 120"
                      className="absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] pointer-events-none"
                      aria-hidden="true"
                    >
                      {/* Target sweet-spot ring */}
                      <circle
                        cx="60"
                        cy="60"
                        r="34"
                        fill="none"
                        stroke={isInPerfectZone ? '#ffffff' : '#fbbf24'}
                        strokeWidth="3"
                        strokeDasharray="6 4"
                        opacity="0.85"
                      />
                      {/* Converging live timing ring */}
                      <circle
                        cx="60"
                        cy="60"
                        r={ringRadius}
                        fill="none"
                        stroke={isInPerfectZone ? '#10b981' : '#f59e0b'}
                        strokeWidth="4"
                      />
                    </svg>
                  )}
                  <span className="font-display font-bold text-base sm:text-lg leading-none">
                    {isLeft ? 'LEFT' : 'RIGHT'}
                  </span>
                  <span className="text-[10px] font-mono-num font-bold mt-1 opacity-85">
                    {isLeft ? '[A / ←]' : '[D / →]'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
