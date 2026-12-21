import React, { useEffect, useState } from 'react';
import { DragStrokeSide } from '../game/dragSprintMath';
import { InputState } from '../game/FixedGearEngine';
import { getMtbGearPerformance } from '../game/staminaMath';
import { DEFAULT_SETTINGS, FreecamControlKey, GameSettings, HudTelemetry } from '../game/types';
import { DragSprintHud } from './DragSprintHud';
import { FreecamSpeedControl } from './FreecamSpeedControl';
import {
  getHudButtonInlineStyle,
  isHudLayoutModified,
  loadHudLayoutFromStorage,
  type HudButtonId,
} from '../game/hudLayout';

interface GameHudProps {
  telemetry: HudTelemetry;
  settings: GameSettings;
  isFullscreen: boolean;
  montageOpen?: boolean;
  montageShooting?: boolean;
  inputRef: React.MutableRefObject<InputState | null>;
  onPause: () => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onQuitToPortrait: () => void;
  onCycleCamera: () => void;
  onToggleMontage?: () => void;
  followBike?: boolean;
  onToggleFollowBike?: () => void;
  onShiftGear: (delta: -1 | 1) => void;
  onToggleAero?: () => void;
  onTriggerHop?: () => void;
  onDragAction?: (side: DragStrokeSide | 'any') => void;
  onFreecamKey: (key: FreecamControlKey, pressed: boolean) => void;
  onFreecamZoomStep: (delta: number) => void;
  onFreecamSpeedChange: (speed: number) => void;
  freecamTilt?: number;
  onFreecamTiltChange?: (tilt: number) => void;
  replayRecordState?: 'idle' | 'armed' | 'recording';
  replayRecordElapsedSec?: number;
  replayRecordMaxSec?: number;
  onStartClipRecord?: () => void;
  onStopClipRecord?: () => void;
  replayFinishNotice?: { id: string; durationSec: number } | null;
  onDismissReplayFinishNotice?: () => void;
  replayActive?: boolean;
  replayPlaying?: boolean;
  replayTimeSec?: number;
  replayDurationSec?: number;
  replayLoop?: boolean;
  onToggleReplayPlay?: () => void;
  onScrubReplayTime?: (sec: number) => void;
  onToggleReplayLoop?: () => void;
  onExitReplay?: () => void;
}

const CAMERA_LABELS: Record<GameSettings['cameraPreset'], string> = {
  chase: 'CHASE',
  low: 'LOW',
  side: 'SIDE',
  cockpit: 'POV',
  chest: 'CHEST',
  firstperson: '1ST PERSON',
  orbit: 'ORBIT',
  freecam: 'FREECAM',
};

export const GameHud: React.FC<GameHudProps> = ({
  telemetry,
  settings,
  isFullscreen,
  montageOpen = false,
  montageShooting = false,
  inputRef,
  onPause,
  onToggleSound,
  onToggleFullscreen,
  onQuitToPortrait,
  onCycleCamera,
  onToggleMontage,
  followBike = false,
  onToggleFollowBike,
  onShiftGear,
  onToggleAero,
  onTriggerHop,
  onDragAction,
  onFreecamKey,
  onFreecamZoomStep,
  onFreecamSpeedChange,
  freecamTilt = 0,
  onFreecamTiltChange,
  replayRecordState = 'idle',
  replayRecordElapsedSec = 0,
  replayRecordMaxSec = 15,
  onStartClipRecord,
  onStopClipRecord,
  replayFinishNotice = null,
  onDismissReplayFinishNotice,
  replayActive = false,
  replayPlaying = false,
  replayTimeSec = 0,
  replayDurationSec = 0,
  replayLoop = true,
  onToggleReplayPlay,
  onScrubReplayTime,
  onToggleReplayLoop,
  onExitReplay,
}) => {
  const [isTouchViewport, setIsTouchViewport] = useState(false);
  const isFreecam = settings.cameraPreset === 'freecam';
  const isFirstPerson = settings.cameraPreset === 'firstperson';
  const isRace = Boolean(telemetry.isRaceMode || settings.mapId === 'philippines-race');
  const isDragSprint = Boolean(telemetry.isDragSprint || settings.mapId === 'drag-sprint');
  const isMtb = telemetry.bikeCategory === 'mtb';
  const mtbPerf = isMtb ? getMtbGearPerformance(telemetry.gearIndex - 1) : null;

  useEffect(() => {
    const checkTouch = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      setIsTouchViewport(coarse || window.innerWidth <= 960 || window.innerHeight <= 500);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  const showTouchControls =
    settings.controlScheme === 'touch' ||
    (settings.controlScheme === 'auto' && isTouchViewport);
  const customHudLayout =
    settings.hudLayout !== undefined ? settings.hudLayout : loadHudLayoutFromStorage();
  const useCustomHudLayout = showTouchControls && isHudLayoutModified(customHudLayout);
  const customBtnStyle = (id: HudButtonId) =>
    customHudLayout?.[id] ? getHudButtonInlineStyle(customHudLayout[id]) : undefined;

  const displaySpeed =
    settings.speedUnit === 'mph'
      ? Math.round(telemetry.speedKmh * 0.621371)
      : telemetry.speedKmh;
  const unitLabel = settings.speedUnit === 'mph' ? 'MPH' : 'KM/H';

  const hopCooldownSec = Math.max(0, telemetry.hopCooldownSec ?? 0);
  const hopCooling = hopCooldownSec > 0.05;

  const setInputFlag = (
    key: 'left' | 'right' | 'pedal' | 'sprint' | 'skid' | 'backpedal' | 'hop' | 'wheelie',
    value: boolean
  ) => {
    if (key === 'hop' && value && hopCooling) {
      return;
    }
    if (inputRef.current) {
      inputRef.current[key] = value;
    }
    if (key === 'hop' && value) {
      onTriggerHop?.();
    }
  };

  const liveFreecamTilt = telemetry.freecamTilt ?? freecamTilt;

  const holdFreecamProps = (key: FreecamControlKey) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onFreecamKey(key, true);
    },
    onPointerUp: () => onFreecamKey(key, false),
    onPointerCancel: () => onFreecamKey(key, false),
    onPointerLeave: () => onFreecamKey(key, false),
  });

  const activeManueverLabel = isMtb
    ? telemetry.isReversing
      ? 'REVERSE PUSH'
      : telemetry.isBraking
      ? 'DISC BRAKE'
      : telemetry.isSprinting
      ? 'SPRINT'
      : telemetry.isCoasting
      ? 'COAST · FREEHUB'
      : null
    : telemetry.skidType === 'fishtail'
    ? 'FISHTAIL SKID'
    : telemetry.skidType === 'whip'
    ? 'WHIP SKID'
    : telemetry.skidType === 'long'
    ? 'LONG SKID'
    : telemetry.isReversing
    ? 'REVERSE PUSH'
    : telemetry.isBraking
    ? 'BACKPEDAL · BRAKE'
    : telemetry.isSprinting
    ? 'SPRINT'
    : null;

  if (montageShooting) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-5 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Top Perimeter Clusters */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Compact Telemetry, MTB Shifter & Active Badges */}
        <div className="flex flex-col items-start gap-1 min-w-0 max-w-[180px] sm:max-w-[210px]">
          <div className="w-full bg-stone-950/88 border border-stone-800 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-lg">
            <div className="flex items-baseline justify-between gap-1.5">
              <div className="flex items-baseline gap-1">
                <span className="font-display font-mono-num text-xl sm:text-3xl [@media(max-height:480px)]:text-xl font-bold text-white leading-none">
                  {displaySpeed}
                </span>
                <span className="text-[10px] font-bold tracking-wider text-amber-400">
                  {unitLabel}
                </span>
              </div>
              <span className="text-[10px] font-mono-num font-medium text-stone-400 whitespace-nowrap">
                {`${telemetry.distanceMeters}m`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-medium text-stone-300 font-mono-num whitespace-nowrap">
              <span>{telemetry.cadenceRpm} RPM</span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.mapId === 'alleycat'
                  ? 'MANILA'
                  : isDragSprint
                  ? 'SEASIDE 200M'
                  : settings.mapId === 'philippines' ||
                    settings.mapId === 'philippines-race' ||
                    settings.mapId === 'lcg3' ||
                    settings.mapId === 'city' ||
                    settings.mapId === 'swiss-alps'
                  ? `${telemetry.gradePercent > 0 ? '+' : ''}${telemetry.gradePercent}%`
                  : `-${telemetry.gradePercent}%`}
              </span>
            </div>

            {/* Sprint Stamina Bar (hidden in Drag Sprint timing duel) */}
            {!isDragSprint && (
              <div className="mt-1.5">
                <div className="flex items-center justify-between text-[9px] font-mono-num font-semibold mb-0.5">
                  <span
                    className={
                      telemetry.staminaCooldown
                        ? 'text-rose-400'
                        : telemetry.isSprinting
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }
                  >
                    {telemetry.staminaCooldown
                      ? `CD ${telemetry.staminaRecoverySec.toFixed(1)}s`
                      : `STAM ${telemetry.stamina}%`}
                  </span>
                  {isRace && telemetry.finalBoostActive ? (
                    <span className="text-amber-300">30s</span>
                  ) : isRace ? (
                    <span className="text-stone-400">10s</span>
                  ) : isMtb && telemetry.staminaMaxCooldownSec <= 14 ? (
                    <span className="text-emerald-300">13s</span>
                  ) : null}
                </div>
                <div className="h-1.5 w-full bg-stone-800 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-100 ${
                      telemetry.staminaCooldown
                        ? 'bg-rose-500'
                        : telemetry.stamina < 25
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.stamina))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {isMtb && mtbPerf && (
            <div className="flex items-center justify-between gap-1 w-full bg-stone-950/88 border border-stone-800 rounded-lg px-1.5 py-1 shadow-lg pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Shift to easier gear"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onShiftGear(-1);
                }}
                className="w-6 h-5 flex items-center justify-center bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded text-[11px] font-bold text-stone-200 cursor-pointer shrink-0"
              >
                -
              </button>
              <span className="text-[10px] sm:text-[11px] font-mono-num font-bold text-amber-400 truncate">
                {telemetry.targetGearIndex !== telemetry.gearIndex
                  ? `G${telemetry.gearIndex}→${telemetry.targetGearIndex}/9 · PEDAL`
                  : `G${telemetry.gearIndex}/9 · ${telemetry.chainringTeeth}×${telemetry.cassetteTeeth}T`}
              </span>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Shift to harder gear"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onShiftGear(1);
                }}
                className="w-6 h-5 flex items-center justify-center bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded text-[11px] font-bold text-stone-200 cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {isRace && (telemetry.aeroActive || telemetry.aeroEligible) && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAero?.();
                }}
                className={`pointer-events-auto px-2 py-0.5 rounded-md border text-[10px] font-display font-bold tracking-wider shadow-md cursor-pointer whitespace-nowrap transition-colors ${
                  telemetry.aeroActive
                    ? 'bg-cyan-400 border-cyan-200 text-stone-950'
                    : 'bg-stone-950/90 hover:bg-stone-800 border-cyan-400 text-cyan-300'
                }`}
              >
                {telemetry.aeroActive ? 'AERO -2% [F]' : 'AERO [F]'}
              </button>
            )}

            {telemetry.draftingActive && (
              <div className="px-2 py-0.5 rounded-md border border-sky-400 bg-sky-500/90 text-stone-950 text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap">
                DRAFT -{telemetry.draftingBonusPct}%
              </div>
            )}

            {telemetry.isWindDucking && (
              <div className="px-2 py-0.5 rounded-md border border-sky-400/70 bg-stone-950/90 text-sky-300 text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap">
                WIND DUCK
              </div>
            )}

            {telemetry.weather === 'rain' && (
              <div className="px-2 py-0.5 rounded-md border border-blue-400/70 bg-stone-950/90 text-blue-300 text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap">
                WET ROAD
              </div>
            )}

            {telemetry.isNightLights && (
              <div className="px-2 py-0.5 rounded-md border border-amber-400/70 bg-stone-950/90 text-amber-300 text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap">
                LIGHTS ON
              </div>
            )}

            {activeManueverLabel && (
              <div
                className={`px-2 py-0.5 rounded-md border text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap ${
                  telemetry.isReversing
                    ? 'bg-orange-600/95 border-orange-400 text-white'
                    : telemetry.isBraking || telemetry.skidType !== 'none'
                    ? 'bg-rose-600/95 border-rose-400 text-white'
                    : telemetry.isCoasting
                    ? 'bg-emerald-500/90 border-emerald-300 text-stone-950'
                    : 'bg-amber-400/95 border-amber-300 text-stone-950'
                }`}
              >
                {activeManueverLabel}
              </div>
            )}

            {telemetry.isAirborne && (
              <div
                data-testid="hud-airborne-badge"
                className="px-2 py-0.5 rounded-md border border-violet-300 bg-violet-500/95 text-white text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap"
              >
                AIRBORNE
              </div>
            )}

            {telemetry.isWheelie && (
              <div
                data-testid="hud-wheelie-badge"
                className={`px-2 py-0.5 rounded-md border text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap ${
                  telemetry.wheelieOutOfControl
                    ? 'bg-rose-600 border-rose-300 text-white animate-pulse'
                    : 'bg-orange-500/95 border-orange-300 text-stone-950'
                }`}
              >
                {telemetry.wheelieOutOfControl
                  ? `OUT OF CONTROL · ${telemetry.wheelieAngleDeg ?? 0}°`
                  : `WHEELIE · ${telemetry.wheelieAngleDeg ?? 0}°`}
              </div>
            )}

            {!isRace && (telemetry.ragdollPenaltySec ?? 0) > 0 && (
              <div
                data-testid="hud-wipeout-badge"
                className="px-2 py-0.5 rounded-md border border-rose-300 bg-rose-700 text-white text-[10px] font-display font-bold tracking-wider shadow-md whitespace-nowrap animate-pulse"
              >
                WIPEOUT · {(telemetry.ragdollPenaltySec ?? 0).toFixed(1)}s
              </div>
            )}
          </div>

          {isRace && (
            <div className="lg:hidden flex flex-col items-start gap-1">
              {(telemetry.raceCountdownSec ?? 0) > 0 ? (
                <div className="px-2 py-0.5 rounded-md border border-amber-400 bg-stone-950/92 text-amber-400 text-[10px] font-display font-bold shadow-md whitespace-nowrap">
                  START {Math.ceil(telemetry.raceCountdownSec ?? 0)}s
                </div>
              ) : (
                <div className="px-2 py-0.5 rounded-md border border-stone-700 bg-stone-950/90 text-sky-300 text-[10px] font-mono-num font-semibold shadow-md whitespace-nowrap">
                  WIND {telemetry.windSpeedKmh ?? 0}km/h · {telemetry.windExposed ? 'EXPOSED' : 'SHELTER'}
                </div>
              )}
              {(telemetry.ragdollPenaltySec ?? 0) > 0 && (
                <div className="px-2 py-0.5 rounded-md border border-rose-400 bg-rose-700 text-white text-[10px] font-display font-bold shadow-md whitespace-nowrap">
                  CRASHED · {(telemetry.ragdollPenaltySec ?? 0).toFixed(1)}s
                </div>
              )}
              {(telemetry.clashAlertSec ?? 0) > 0 && (telemetry.ragdollPenaltySec ?? 0) <= 0 && (
                <div className="px-2 py-0.5 rounded-md border border-orange-400 bg-orange-600 text-white text-[10px] font-display font-bold shadow-md whitespace-nowrap">
                  CLASH!
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Center: Slim Criterium Status Pill (only on wide screens, never pushes right buttons) */}
        {isRace && (
          <div className="hidden lg:flex flex-col items-center gap-1 min-w-0 max-w-sm">
            {(telemetry.raceCountdownSec ?? 0) > 0 ? (
              <div className="bg-stone-950/92 border border-amber-400 rounded-xl px-3.5 py-1 text-center shadow-xl">
                <div className="font-display text-xs font-bold tracking-wider text-amber-400">
                  RACE START IN {Math.ceil(telemetry.raceCountdownSec ?? 0)}s · MOTOS FORMING
                </div>
              </div>
            ) : (
              <div className="bg-stone-950/88 border border-stone-800 rounded-xl px-3 py-1 flex items-center gap-2 text-[11px] font-mono-num font-semibold text-stone-200 shadow-lg whitespace-nowrap">
                <span
                  className={
                    (telemetry.windSpeedKmh ?? 0) >= 30
                      ? 'text-rose-300'
                      : (telemetry.windSpeedKmh ?? 0) <= 4
                      ? 'text-emerald-300'
                      : 'text-sky-300'
                  }
                >
                  WIND {telemetry.windSpeedKmh ?? 0}km/h ({telemetry.windLabel ?? 'CALM'})
                </span>
                {(telemetry.windSpeedKmh ?? 0) > 4 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={telemetry.windExposed ? 'text-rose-400' : 'text-emerald-400'}>
                      {telemetry.windExposed ? 'EXPOSED' : 'SHELTERED'}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-1">
              {(telemetry.ragdollPenaltySec ?? 0) > 0 && (
                <div className="px-2.5 py-0.5 rounded-md border border-rose-400 bg-rose-700 text-white text-[11px] font-display font-bold tracking-wider shadow-lg">
                  CRASHED · {(telemetry.ragdollPenaltySec ?? 0).toFixed(1)}s
                </div>
              )}
              {(telemetry.clashAlertSec ?? 0) > 0 && (telemetry.ragdollPenaltySec ?? 0) <= 0 && (
                <div className="px-2.5 py-0.5 rounded-md border border-orange-400 bg-orange-600 text-white text-[11px] font-display font-bold tracking-wider shadow-lg">
                  PELOTON CLASH!
                </div>
              )}
              {telemetry.finalBoostActive && (
                <div className="px-2 py-0.5 rounded-md border border-amber-300 bg-amber-400 text-stone-950 text-[10px] font-display font-bold tracking-wider shadow-md">
                  FINAL 300M · 30s BOOST
                </div>
              )}
              {(telemetry.breakawayGapMeters ?? 0) >= 14 && (
                <div className="px-2 py-0.5 rounded-md border border-cyan-300 bg-cyan-500 text-stone-950 text-[10px] font-display font-bold tracking-wider shadow-md">
                  BREAKAWAY +{telemetry.breakawayGapMeters}m
                </div>
              )}
              {telemetry.blockingActive && (
                <div className="px-2 py-0.5 rounded-md border border-rose-300 bg-rose-600 text-white text-[10px] font-display font-bold tracking-wider shadow-md">
                  BLOCKED
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top-Right: Utility Buttons always pinned first, Rank / Score stacked cleanly below */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cycle camera angle"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              className="h-8 sm:h-10 px-2 sm:px-2.5 flex items-center justify-center bg-stone-950/88 hover:bg-stone-800 border border-stone-800 rounded-xl text-[10px] sm:text-[11px] font-display font-bold tracking-wider text-amber-400 shadow-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {CAMERA_LABELS[settings.cameraPreset]}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen landscape'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center bg-stone-950/88 hover:bg-stone-800 border border-stone-800 rounded-xl text-stone-100 shadow-lg transition-colors cursor-pointer shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                {isFullscreen ? (
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                ) : (
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={settings.soundEnabled ? 'Mute sound' : 'Unmute sound'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSound();
              }}
              className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center bg-stone-950/88 hover:bg-stone-800 border border-stone-800 rounded-xl text-stone-100 shadow-lg transition-colors cursor-pointer shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {settings.soundEnabled ? (
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
                ) : (
                  <path d="M22 9l-6 6M16 9l6 6" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center bg-stone-950/88 hover:bg-stone-800 border border-stone-800 rounded-xl text-stone-100 shadow-lg transition-colors cursor-pointer shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Quit fullscreen to portrait"
              onClick={(e) => {
                e.currentTarget.blur();
                onQuitToPortrait();
              }}
              className="h-8 sm:h-10 px-2 sm:px-2.5 flex items-center justify-center bg-stone-950/88 hover:bg-rose-950 border border-stone-800 hover:border-rose-500/60 rounded-xl text-[10px] sm:text-xs font-display font-bold tracking-wider text-stone-200 hover:text-rose-200 shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              QUIT
            </button>
          </div>

          {!isDragSprint && (
            <div className="bg-stone-950/88 border border-stone-800 rounded-xl px-2.5 py-1 sm:px-3 sm:py-1.5 text-right shadow-lg">
              <div className="font-display font-mono-num text-lg sm:text-2xl [@media(max-height:480px)]:text-lg font-bold text-amber-400 leading-none">
                {isRace ? `P${telemetry.raceRank ?? 1}/${telemetry.raceTotalRiders ?? 11}` : telemetry.score.toLocaleString()}
              </div>
              <div className="text-[10px] font-medium text-stone-300 mt-0.5 font-mono-num whitespace-nowrap">
                {settings.mapId === 'alleycat'
                  ? telemetry.comboMultiplier > 1
                    ? `Manila · ${telemetry.comboMultiplier}x`
                    : 'Manila Alleycat'
                  : isRace
                  ? `${telemetry.raceRemainingMeters ?? 0}m · ${telemetry.philippinesZone}`
                  : settings.mapId === 'philippines'
                  ? `L${telemetry.critLap} · ${telemetry.philippinesZone}${
                      telemetry.comboMultiplier > 1 ? ` · ${telemetry.comboMultiplier}x` : ''
                    }`
                  : settings.mapId === 'lcg3' || settings.mapId === 'city' || settings.mapId === 'swiss-alps'
                  ? `${telemetry.philippinesZone}${
                      telemetry.comboMultiplier > 1 ? ` · ${telemetry.comboMultiplier}x` : ''
                    }`
                  : telemetry.comboMultiplier > 1
                  ? `${telemetry.comboMultiplier}x · ${telemetry.nearMisses} Passes`
                  : `${telemetry.nearMisses} Passes`}
              </div>
            </div>
          )}

          {isFreecam && onToggleFollowBike && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-follow-bike-btn"
              aria-pressed={followBike}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFollowBike();
              }}
              title="Stick freecam to bike/character while allowing movement & 360 look"
              className={`pointer-events-auto px-2.5 py-1 rounded-lg border text-[11px] font-display font-bold tracking-wider shadow-lg cursor-pointer transition-colors whitespace-nowrap ${
                followBike
                  ? 'bg-emerald-400 border-emerald-300 text-stone-950'
                  : 'bg-stone-950/90 hover:bg-stone-800 border-emerald-400/60 text-emerald-300'
              }`}
            >
              {followBike ? 'FOLLOW ON' : 'FOLLOW BIKE'}
            </button>
          )}

          {isFreecam && onToggleMontage && (
            <button
              type="button"
              tabIndex={-1}
              aria-pressed={montageOpen}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMontage();
              }}
              className={`pointer-events-auto px-2.5 py-1 rounded-lg border text-[11px] font-display font-bold tracking-wider shadow-lg cursor-pointer transition-colors whitespace-nowrap ${
                montageOpen
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-stone-950/90 hover:bg-stone-800 border-amber-400/70 text-amber-300'
              }`}
            >
              {montageOpen ? 'MONTAGE ON' : 'MONTAGE'}
            </button>
          )}
        </div>
      </div>

      {/* Completion Toast Notification after Gameplay Clip finishes */}
      {replayFinishNotice && (
        <div
          data-testid="replay-finish-toast"
          role="status"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-auto max-w-[92vw]"
        >
          <div className="bg-stone-950/95 border border-emerald-400/75 rounded-xl px-3.5 py-2 shadow-2xl flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
            <div className="text-xs font-medium text-stone-100">
              <span className="font-bold text-emerald-300">
                Clip Recorded ({replayFinishNotice.durationSec.toFixed(1)}s)!
              </span>{' '}
              Pause <span className="text-amber-300 font-semibold">[P]</span> to play in Freecam or re-film with Montage.
            </div>
            {onDismissReplayFinishNotice && (
              <button
                type="button"
                aria-label="Dismiss clip notification"
                onClick={onDismissReplayFinishNotice}
                className="px-1.5 py-0.5 text-stone-400 hover:text-stone-100 cursor-pointer shrink-0"
              >
                ×
              </button>
            )}
          </div>
        </div>
      )}

      {/* Right-Side Pop-Up Red REC Button when Armed or Recording */}
      {!replayActive && (replayRecordState === 'armed' || replayRecordState === 'recording') && (
        <div
          data-testid="hud-clip-rec-dock"
          className="fixed right-2 sm:right-4 top-[42%] -translate-y-1/2 z-20 pointer-events-auto"
        >
          {replayRecordState === 'armed' ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-clip-rec-btn"
              aria-label={`Start ${replayRecordMaxSec}s gameplay clip recording`}
              onClick={(e) => {
                e.currentTarget.blur();
                onStartClipRecord?.();
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 border-2 border-rose-300 shadow-2xl cursor-pointer transition-all"
            >
              <span className="w-3 h-3 rounded-full bg-white shadow" />
              <div className="flex flex-col items-start leading-tight">
                <span className="font-display text-xs font-bold tracking-wider text-white">
                  REC
                </span>
                <span className="text-[10px] font-mono-num font-semibold text-rose-100">
                  {replayRecordMaxSec}s
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-clip-stop-btn"
              aria-label="Stop gameplay clip recording"
              onClick={(e) => {
                e.currentTarget.blur();
                onStopClipRecord?.();
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 border-2 border-white shadow-2xl cursor-pointer transition-all"
            >
              <span className="w-3 h-3 rounded-sm bg-white animate-pulse" />
              <div className="flex flex-col items-start leading-tight">
                <span className="font-display text-[11px] font-bold tracking-wider text-white">
                  STOP
                </span>
                <span className="text-[10px] font-mono-num font-bold text-rose-100">
                  {replayRecordElapsedSec.toFixed(1)}/{replayRecordMaxSec}s
                </span>
              </div>
            </button>
          )}
        </div>
      )}

      {/* Gameplay Freecam Movement Speed + Replay Playback Controls */}
      {isFreecam && (
        <div className="self-center mt-1.5 mb-auto flex flex-col items-center gap-1.5 pointer-events-none">
          <FreecamSpeedControl
            compact
            speed={settings.freecamSpeed ?? DEFAULT_SETTINGS.freecamSpeed}
            onChange={onFreecamSpeedChange}
            tilt={liveFreecamTilt}
            onTiltChange={onFreecamTiltChange}
          />
          {replayActive && (
            <div
              data-testid="replay-playback-bar"
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 bg-stone-950/92 border border-sky-400/60 rounded-xl px-2.5 py-1.5 shadow-2xl max-w-[92vw]"
            >
              <span className="text-[10px] font-display font-bold tracking-wider text-sky-300">
                REPLAY · FREECAM
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="replay-play-pause-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleReplayPlay?.();
                }}
                className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-stone-950 text-[10px] font-bold cursor-pointer"
              >
                {replayPlaying ? 'Pause' : 'Play'}
              </button>
              <input
                type="range"
                aria-label="Replay clip time seconds"
                min={0}
                max={Math.max(0.25, replayDurationSec)}
                step={0.05}
                value={Math.min(replayDurationSec, replayTimeSec)}
                onChange={(e) => onScrubReplayTime?.(Number(e.target.value))}
                className="w-24 sm:w-32 accent-sky-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono-num text-stone-200 whitespace-nowrap">
                {replayTimeSec.toFixed(1)}/{replayDurationSec.toFixed(1)}s
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleReplayLoop?.();
                }}
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                  replayLoop
                    ? 'bg-sky-400/20 border-sky-400/60 text-sky-200'
                    : 'bg-stone-900 border-stone-700 text-stone-400'
                }`}
              >
                {replayLoop ? 'Loop' : '1×'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="replay-exit-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onExitReplay?.();
                }}
                className="px-2 py-0.5 rounded bg-stone-800 hover:bg-rose-700 border border-stone-600 text-[10px] font-semibold text-stone-100 cursor-pointer"
              >
                Exit
              </button>
            </div>
          )}
        </div>
      )}

      {/* Drag Sprint Minigame Overlay */}
      {isDragSprint && !isFreecam && (
        <DragSprintHud
          telemetry={telemetry}
          onDragAction={(side) => onDragAction?.(side)}
        />
      )}

      {/* Bottom Controls: Always keep Freecam pads & riding buttons active and unblocked */}
      {showTouchControls && isFreecam ? (
        <div className="flex items-end justify-between gap-2 pb-1 pointer-events-auto">
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              aria-label="Freecam forward"
              {...holdFreecamProps('fwd')}
              className={`${
                montageOpen ? 'w-11 h-9 sm:w-12 sm:h-10' : 'w-14 h-12 sm:w-16 sm:h-14'
              } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
            >
              FWD
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Freecam left"
                {...holdFreecamProps('left')}
                className={`${
                  montageOpen ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-12 h-12 sm:w-14 sm:h-14'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                L
              </button>
              <button
                type="button"
                aria-label="Freecam backward"
                {...holdFreecamProps('back')}
                className={`${
                  montageOpen ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-12 h-12 sm:w-14 sm:h-14'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                BK
              </button>
              <button
                type="button"
                aria-label="Freecam right"
                {...holdFreecamProps('right')}
                className={`${
                  montageOpen ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-12 h-12 sm:w-14 sm:h-14'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                R
              </button>
            </div>
          </div>

          {!montageOpen && (
            <div className="hidden sm:block text-[11px] font-medium text-stone-300 bg-stone-950/75 px-3 py-1 rounded-md">
              Drag screen to look · Pinch to zoom
            </div>
          )}

          <div className="flex flex-col items-end gap-1">
            {/* 360° Rotate / Tilt Left & Right Buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Rotate camera left"
                title="Hold to rotate camera left (360°)"
                {...holdFreecamProps('tiltLeft')}
                className={`${
                  montageOpen ? 'h-9 px-2.5' : 'h-10 sm:h-11 px-3'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-amber-300 shadow-xl select-none touch-none`}
              >
                ↺ L
              </button>
              {onFreecamTiltChange && (
                <button
                  type="button"
                  aria-label="Reset camera tilt"
                  title="Reset camera tilt to 0°"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onFreecamTiltChange(0);
                  }}
                  className={`${
                    montageOpen ? 'h-9 px-2' : 'h-10 sm:h-11 px-2.5'
                  } flex items-center justify-center bg-stone-900/92 active:bg-stone-700 border border-stone-700 rounded-xl font-mono-num font-bold text-[11px] text-stone-200 shadow-xl select-none touch-none`}
                >
                  {Math.round(liveFreecamTilt)}°
                </button>
              )}
              <button
                type="button"
                aria-label="Rotate camera right"
                title="Hold to rotate camera right (360°)"
                {...holdFreecamProps('tiltRight')}
                className={`${
                  montageOpen ? 'h-9 px-2.5' : 'h-10 sm:h-11 px-3'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-amber-300 shadow-xl select-none touch-none`}
              >
                R ↻
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(-0.34);
                  onFreecamKey('zoomOut', true);
                }}
                onPointerUp={() => onFreecamKey('zoomOut', false)}
                onPointerCancel={() => onFreecamKey('zoomOut', false)}
                onPointerLeave={() => onFreecamKey('zoomOut', false)}
                className={`${
                  montageOpen ? 'h-9 px-2.5' : 'h-11 sm:h-12 px-3'
                } flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                ZOOM -
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(0.34);
                  onFreecamKey('zoomIn', true);
                }}
                onPointerUp={() => onFreecamKey('zoomIn', false)}
                onPointerCancel={() => onFreecamKey('zoomIn', false)}
                onPointerLeave={() => onFreecamKey('zoomIn', false)}
                className={`${
                  montageOpen ? 'h-9 px-2.5' : 'h-11 sm:h-12 px-3'
                } flex items-center justify-center bg-amber-400/95 active:bg-amber-300 border border-amber-300 rounded-xl font-display font-bold text-xs text-stone-950 shadow-xl select-none touch-none`}
              >
                ZOOM +
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Freecam down"
                {...holdFreecamProps('down')}
                className={`${
                  montageOpen ? 'h-9 px-3' : 'h-11 sm:h-12 px-4'
                } flex items-center justify-center bg-stone-900/92 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                DOWN
              </button>
              <button
                type="button"
                aria-label="Freecam up"
                {...holdFreecamProps('up')}
                className={`${
                  montageOpen ? 'h-9 px-3' : 'h-11 sm:h-12 px-4'
                } flex items-center justify-center bg-stone-900/92 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-xs text-stone-100 shadow-xl select-none touch-none`}
              >
                UP
              </button>
            </div>
          </div>
        </div>
      ) : isDragSprint ? (
        <div className="h-1" />
      ) : useCustomHudLayout && customHudLayout ? (
        <div data-testid="hud-custom-buttons-layer" className="fixed inset-0 z-10 pointer-events-none">
          <button
            type="button"
            aria-label="Steer left"
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('left', true);
            }}
            onPointerUp={() => setInputFlag('left', false)}
            onPointerCancel={() => setInputFlag('left', false)}
            onPointerLeave={() => setInputFlag('left', false)}
            style={customBtnStyle('steerLeft')}
            className="fixed pointer-events-auto w-14 h-14 sm:w-[72px] sm:h-[72px] flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-2xl text-stone-100 shadow-xl select-none touch-none"
          >
            <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Steer right"
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('right', true);
            }}
            onPointerUp={() => setInputFlag('right', false)}
            onPointerCancel={() => setInputFlag('right', false)}
            onPointerLeave={() => setInputFlag('right', false)}
            style={customBtnStyle('steerRight')}
            className="fixed pointer-events-auto w-14 h-14 sm:w-[72px] sm:h-[72px] flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-2xl text-stone-100 shadow-xl select-none touch-none"
          >
            <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            data-testid="hud-touch-wheelie-btn"
            aria-label="Hold to wheelie"
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('wheelie', true);
            }}
            onPointerUp={() => setInputFlag('wheelie', false)}
            onPointerCancel={() => setInputFlag('wheelie', false)}
            onPointerLeave={() => setInputFlag('wheelie', false)}
            style={customBtnStyle('wheelie')}
            className={`fixed pointer-events-auto h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap transition-colors ${
              telemetry.isWheelie
                ? telemetry.wheelieOutOfControl
                  ? 'bg-rose-600 border-rose-300 text-white'
                  : 'bg-orange-400 border-orange-200 text-stone-950'
                : 'bg-stone-950/90 active:bg-orange-400 active:text-stone-950 border-orange-400/70 text-orange-300'
            }`}
          >
            WHEELIE
          </button>
          <button
            type="button"
            data-testid="hud-touch-hop-btn"
            aria-label={hopCooling ? `Hop cooling down (${hopCooldownSec.toFixed(1)}s)` : 'Bunny hop'}
            disabled={hopCooling}
            onPointerDown={(e) => {
              e.preventDefault();
              if (!hopCooling) {
                setInputFlag('hop', true);
              }
            }}
            onPointerUp={() => setInputFlag('hop', false)}
            onPointerCancel={() => setInputFlag('hop', false)}
            onPointerLeave={() => setInputFlag('hop', false)}
            style={customBtnStyle('hop')}
            className={`fixed pointer-events-auto h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold font-mono-num text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap transition-colors ${
              telemetry.isAirborne
                ? 'bg-violet-400 border-violet-200 text-stone-950'
                : hopCooling
                ? 'bg-stone-900/85 border-stone-700 text-stone-400 cursor-not-allowed'
                : 'bg-stone-950/90 active:bg-violet-400 active:text-stone-950 border-violet-400/70 text-violet-300'
            }`}
          >
            {hopCooling ? `HOP ${hopCooldownSec.toFixed(1)}s` : 'HOP'}
          </button>
          {isMtb && (
            <>
              {isRace && (telemetry.aeroEligible || telemetry.aeroActive) && (
                <button
                  type="button"
                  aria-label="Toggle Aero Mode"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onToggleAero?.();
                  }}
                  style={customBtnStyle('aero')}
                  className={`fixed pointer-events-auto h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap ${
                    telemetry.aeroActive
                      ? 'bg-cyan-400 border-cyan-200 text-stone-950'
                      : 'bg-stone-950/88 border-cyan-400 text-cyan-300'
                  }`}
                >
                  AERO
                </button>
              )}
              <button
                type="button"
                aria-label="Shift down"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onShiftGear(-1);
                }}
                style={customBtnStyle('shiftDown')}
                className="fixed pointer-events-auto h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-[11px] sm:text-xs text-stone-100 shadow-xl select-none touch-none whitespace-nowrap"
              >
                SHIFT -
              </button>
              <button
                type="button"
                aria-label="Shift up"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onShiftGear(1);
                }}
                style={customBtnStyle('shiftUp')}
                className="fixed pointer-events-auto h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-[11px] sm:text-xs text-amber-400 shadow-xl select-none touch-none whitespace-nowrap"
              >
                SHIFT +
              </button>
            </>
          )}
          {!isMtb && (
            <button
              type="button"
              aria-label="Backpedal brake"
              onPointerDown={(e) => {
                e.preventDefault();
                setInputFlag('backpedal', true);
              }}
              onPointerUp={() => setInputFlag('backpedal', false)}
              onPointerCancel={() => setInputFlag('backpedal', false)}
              onPointerLeave={() => setInputFlag('backpedal', false)}
              style={customBtnStyle('backpedal')}
              className="fixed pointer-events-auto h-14 sm:h-[72px] px-2.5 sm:px-3.5 flex items-center justify-center bg-orange-600/92 active:bg-orange-500 border border-orange-400/60 rounded-2xl font-display font-bold text-[11px] sm:text-xs text-white shadow-xl select-none touch-none whitespace-nowrap"
            >
              BACKPEDAL
            </button>
          )}
          <button
            type="button"
            aria-label={isMtb ? 'Brake' : 'Skid'}
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('skid', true);
            }}
            onPointerUp={() => setInputFlag('skid', false)}
            onPointerCancel={() => setInputFlag('skid', false)}
            onPointerLeave={() => setInputFlag('skid', false)}
            style={customBtnStyle('skid')}
            className="fixed pointer-events-auto h-14 sm:h-[72px] px-3 sm:px-4 flex items-center justify-center bg-rose-600/90 active:bg-rose-500 border border-rose-400/50 rounded-2xl font-display font-bold text-xs sm:text-sm text-white shadow-xl select-none touch-none whitespace-nowrap"
          >
            {isMtb ? 'BRAKE' : 'SKID'}
          </button>
          <button
            type="button"
            aria-label="Pedal"
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('pedal', true);
            }}
            onPointerUp={() => setInputFlag('pedal', false)}
            onPointerCancel={() => setInputFlag('pedal', false)}
            onPointerLeave={() => setInputFlag('pedal', false)}
            style={customBtnStyle('pedal')}
            className="fixed pointer-events-auto h-14 sm:h-[72px] px-3 sm:px-4 flex items-center justify-center bg-stone-800/95 active:bg-stone-700 border border-stone-600 rounded-2xl font-display font-bold text-xs sm:text-sm text-stone-100 shadow-xl select-none touch-none whitespace-nowrap"
          >
            PEDAL
          </button>
          <button
            type="button"
            aria-label="Sprint"
            onPointerDown={(e) => {
              e.preventDefault();
              setInputFlag('sprint', true);
            }}
            onPointerUp={() => setInputFlag('sprint', false)}
            onPointerCancel={() => setInputFlag('sprint', false)}
            onPointerLeave={() => setInputFlag('sprint', false)}
            style={customBtnStyle('sprint')}
            className="fixed pointer-events-auto h-14 sm:h-[72px] px-3 sm:px-4 flex items-center justify-center bg-amber-400/95 active:bg-amber-300 border border-amber-300 rounded-2xl font-display font-bold text-xs sm:text-sm text-stone-950 shadow-xl select-none touch-none whitespace-nowrap"
          >
            SPRINT
          </button>
        </div>
      ) : showTouchControls ? (
        <div className="flex items-end justify-between gap-2 sm:gap-4 pb-1 pointer-events-auto">
          {/* Left Thumb: Steer Left / Right */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              aria-label="Steer left"
              onPointerDown={(e) => {
                e.preventDefault();
                setInputFlag('left', true);
              }}
              onPointerUp={() => setInputFlag('left', false)}
              onPointerCancel={() => setInputFlag('left', false)}
              onPointerLeave={() => setInputFlag('left', false)}
              className="w-12 h-14 sm:w-[72px] sm:h-[72px] [@media(max-height:480px)]:w-16 [@media(max-height:480px)]:h-16 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-2xl text-stone-100 shadow-xl select-none touch-none"
            >
              <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Steer right"
              onPointerDown={(e) => {
                e.preventDefault();
                setInputFlag('right', true);
              }}
              onPointerUp={() => setInputFlag('right', false)}
              onPointerCancel={() => setInputFlag('right', false)}
              onPointerLeave={() => setInputFlag('right', false)}
              className="w-12 h-14 sm:w-[72px] sm:h-[72px] [@media(max-height:480px)]:w-16 [@media(max-height:480px)]:h-16 flex items-center justify-center bg-stone-950/85 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-2xl text-stone-100 shadow-xl select-none touch-none"
            >
              <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          {/* Right Thumb: Hop + Wheelie + Optional XT Shifters + Brake/Skid + Pedal + Sprint */}
          <div className="flex flex-col items-end gap-1.5 sm:gap-2 min-w-0">
            <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end">
              <button
                type="button"
                data-testid="hud-touch-wheelie-btn"
                aria-label="Hold to wheelie"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setInputFlag('wheelie', true);
                }}
                onPointerUp={() => setInputFlag('wheelie', false)}
                onPointerCancel={() => setInputFlag('wheelie', false)}
                onPointerLeave={() => setInputFlag('wheelie', false)}
                className={`h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap transition-colors ${
                  telemetry.isWheelie
                    ? telemetry.wheelieOutOfControl
                      ? 'bg-rose-600 border-rose-300 text-white'
                      : 'bg-orange-400 border-orange-200 text-stone-950'
                    : 'bg-stone-950/90 active:bg-orange-400 active:text-stone-950 border-orange-400/70 text-orange-300'
                }`}
              >
                WHEELIE
              </button>
              <button
                type="button"
                data-testid="hud-touch-hop-btn"
                aria-label={hopCooling ? `Hop cooling down (${hopCooldownSec.toFixed(1)}s)` : 'Bunny hop'}
                disabled={hopCooling}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hopCooling) {
                    setInputFlag('hop', true);
                  }
                }}
                onPointerUp={() => setInputFlag('hop', false)}
                onPointerCancel={() => setInputFlag('hop', false)}
                onPointerLeave={() => setInputFlag('hop', false)}
                className={`h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold font-mono-num text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap transition-colors ${
                  telemetry.isAirborne
                    ? 'bg-violet-400 border-violet-200 text-stone-950'
                    : hopCooling
                    ? 'bg-stone-900/85 border-stone-700 text-stone-400 opacity-75 cursor-not-allowed'
                    : 'bg-stone-950/90 active:bg-violet-400 active:text-stone-950 border-violet-400/70 text-violet-300'
                }`}
              >
                {hopCooling ? `HOP ${hopCooldownSec.toFixed(1)}s` : 'HOP'}
              </button>
              {isMtb && (
                <>
                  {isRace && (telemetry.aeroEligible || telemetry.aeroActive) && (
                    <button
                      type="button"
                      aria-label="Toggle Aero Mode"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        onToggleAero?.();
                      }}
                      className={`h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center border rounded-xl font-display font-bold text-[11px] sm:text-xs shadow-xl select-none touch-none whitespace-nowrap ${
                        telemetry.aeroActive
                          ? 'bg-cyan-400 border-cyan-200 text-stone-950'
                          : 'bg-stone-950/88 border-cyan-400 text-cyan-300'
                      }`}
                    >
                      AERO
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Shift down"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      onShiftGear(-1);
                    }}
                    className="h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-[11px] sm:text-xs text-stone-100 shadow-xl select-none touch-none whitespace-nowrap"
                  >
                    SHIFT -
                  </button>
                  <button
                    type="button"
                    aria-label="Shift up"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      onShiftGear(1);
                    }}
                    className="h-9 px-2.5 sm:h-10 sm:px-3.5 flex items-center justify-center bg-stone-950/88 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-xl font-display font-bold text-[11px] sm:text-xs text-amber-400 shadow-xl select-none touch-none whitespace-nowrap"
                  >
                    SHIFT +
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-2">
              {!isMtb && (
                <button
                  type="button"
                  aria-label="Backpedal brake"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setInputFlag('backpedal', true);
                  }}
                  onPointerUp={() => setInputFlag('backpedal', false)}
                  onPointerCancel={() => setInputFlag('backpedal', false)}
                  onPointerLeave={() => setInputFlag('backpedal', false)}
                  className="h-14 sm:h-[72px] [@media(max-height:480px)]:h-16 px-2 sm:px-3.5 flex items-center justify-center bg-orange-600/92 active:bg-orange-500 border border-orange-400/60 rounded-2xl font-display font-bold text-[11px] sm:text-xs text-white shadow-xl select-none touch-none whitespace-nowrap"
                >
                  BACKPEDAL
                </button>
              )}
              <button
                type="button"
                aria-label={isMtb ? 'Brake' : 'Skid'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setInputFlag('skid', true);
                }}
                onPointerUp={() => setInputFlag('skid', false)}
                onPointerCancel={() => setInputFlag('skid', false)}
                onPointerLeave={() => setInputFlag('skid', false)}
                className="h-14 sm:h-[72px] [@media(max-height:480px)]:h-16 px-2.5 sm:px-4 flex items-center justify-center bg-rose-600/90 active:bg-rose-500 border border-rose-400/50 rounded-2xl font-display font-bold text-xs sm:text-sm text-white shadow-xl select-none touch-none whitespace-nowrap"
              >
                {isMtb ? 'BRAKE' : 'SKID'}
              </button>
              <button
                type="button"
                aria-label="Pedal"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setInputFlag('pedal', true);
                }}
                onPointerUp={() => setInputFlag('pedal', false)}
                onPointerCancel={() => setInputFlag('pedal', false)}
                onPointerLeave={() => setInputFlag('pedal', false)}
                className="h-14 sm:h-[72px] [@media(max-height:480px)]:h-16 px-2.5 sm:px-4 flex items-center justify-center bg-stone-800/95 active:bg-stone-700 border border-stone-600 rounded-2xl font-display font-bold text-xs sm:text-sm text-stone-100 shadow-xl select-none touch-none whitespace-nowrap"
              >
                PEDAL
              </button>
              <button
                type="button"
                aria-label="Sprint"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setInputFlag('sprint', true);
                }}
                onPointerUp={() => setInputFlag('sprint', false)}
                onPointerCancel={() => setInputFlag('sprint', false)}
                onPointerLeave={() => setInputFlag('sprint', false)}
                className="h-14 sm:h-[72px] [@media(max-height:480px)]:h-16 px-2.5 sm:px-4 flex items-center justify-center bg-amber-400/95 active:bg-amber-300 border border-amber-300 rounded-2xl font-display font-bold text-xs sm:text-sm text-stone-950 shadow-xl select-none touch-none whitespace-nowrap"
              >
                SPRINT
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`flex items-center gap-2 ${
            isFreecam && montageOpen ? 'justify-end' : 'justify-center'
          }`}
        >
          {!(isFreecam && montageOpen) && (
            <p className="text-xs font-medium text-stone-200 bg-stone-950/75 px-3.5 py-1.5 rounded-md">
              {replayActive && isFreecam
                ? 'REPLAY FREECAM · Drag Look · W A S D / I J K L Fly · E/O Up · Q/U Down · = / - Zoom · , / . Tilt · C Cam'
                : isFreecam
                ? isMtb
                  ? 'Drag Look · Scroll / I J K L U O Fly · = / - Zoom · A / D Steer · W Pedal · Q / E Shift · X Hop · Z Wheelie · S Brake · C Cam'
                  : 'Drag Look · Scroll / I J K L U O Fly · = / - Zoom · A / D Steer · W Pedal · X Hop · Z Wheelie · S Skid · B Backpedal · C Cam'
                : isFirstPerson
                ? isMtb
                  ? 'Drag Look · A / D Steer · W Pedal · Shift Sprint · Q / E Shift · X Hop · Z Wheelie · S / Space Brake · C Cam'
                  : 'Drag Look · A / D Steer · W Pedal · Shift Sprint · X Hop · Z Wheelie · S / Space Skid · B Backpedal · C Cam'
                : settings.cameraPreset === 'orbit'
                ? isMtb
                  ? 'Drag Orbit · Scroll Zoom · A / D Steer · W Pedal · Shift Sprint · Q / E Shift · X Hop · Z Wheelie · S / Space Brake · C Cam'
                  : 'Drag Orbit · Scroll Zoom · A / D Steer · W Pedal · Shift Sprint · X Hop · Z Wheelie · S / Space Skid · B Backpedal · C Cam'
                : isMtb
                ? 'A / D Steer · W Pedal · Shift Sprint · Q / E Shift · X Hop · Z Wheelie · S / Space Brake · C Cam · P Pause'
                : 'A / D Steer · W Pedal · Shift Sprint · X Hop · Z Wheelie · S / Space Skid · B Backpedal · C Cam · P Pause'}
            </p>
          )}
          {!isFreecam && (
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                data-testid="hud-hop-btn"
                aria-label={hopCooling ? `Hop cooling down (${hopCooldownSec.toFixed(1)}s)` : 'Bunny hop'}
                disabled={hopCooling}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hopCooling) {
                    setInputFlag('hop', true);
                  }
                }}
                onPointerUp={() => setInputFlag('hop', false)}
                onPointerCancel={() => setInputFlag('hop', false)}
                onPointerLeave={() => setInputFlag('hop', false)}
                className={`px-2.5 py-1.5 border rounded-md text-xs font-display font-mono-num font-bold tracking-wider select-none whitespace-nowrap shadow-md transition-colors ${
                  telemetry.isAirborne
                    ? 'bg-violet-400 border-violet-200 text-stone-950 cursor-pointer'
                    : hopCooling
                    ? 'bg-stone-900/85 border-stone-700 text-stone-400 opacity-75 cursor-not-allowed'
                    : 'bg-violet-600/90 hover:bg-violet-500 active:bg-violet-400 border-violet-400/60 text-white cursor-pointer'
                }`}
              >
                {hopCooling ? `HOP ${hopCooldownSec.toFixed(1)}s` : 'HOP [X]'}
              </button>
              <button
                type="button"
                data-testid="hud-wheelie-btn"
                aria-label="Hold to wheelie"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setInputFlag('wheelie', true);
                }}
                onPointerUp={() => setInputFlag('wheelie', false)}
                onPointerCancel={() => setInputFlag('wheelie', false)}
                onPointerLeave={() => setInputFlag('wheelie', false)}
                className={`px-2.5 py-1.5 border rounded-md text-xs font-display font-bold tracking-wider cursor-pointer select-none whitespace-nowrap shadow-md transition-colors ${
                  telemetry.isWheelie
                    ? telemetry.wheelieOutOfControl
                      ? 'bg-rose-600 border-rose-300 text-white animate-pulse'
                      : 'bg-orange-400 border-orange-200 text-stone-950'
                    : 'bg-orange-600/90 hover:bg-orange-500 active:bg-orange-400 border-orange-400/60 text-white'
                }`}
              >
                WHEELIE [Z]
              </button>
              {!isMtb && (
                <button
                  type="button"
                  aria-label="Backpedal brake"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setInputFlag('backpedal', true);
                  }}
                  onPointerUp={() => setInputFlag('backpedal', false)}
                  onPointerCancel={() => setInputFlag('backpedal', false)}
                  onPointerLeave={() => setInputFlag('backpedal', false)}
                  className="px-2.5 py-1.5 bg-orange-600/90 hover:bg-orange-500 active:bg-orange-400 border border-orange-400/60 rounded-md text-xs font-display font-bold tracking-wider text-white cursor-pointer select-none whitespace-nowrap shadow-md"
                >
                  BACKPEDAL [B]
                </button>
              )}
            </div>
          )}
          {isFreecam && (
            <div className="flex items-center gap-1 pointer-events-auto">
              <button
                type="button"
                aria-label="Rotate camera left"
                title="Hold to rotate camera left (360°)"
                {...holdFreecamProps('tiltLeft')}
                className="px-2 py-1.5 bg-stone-950/90 hover:bg-stone-800 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-md text-xs font-bold text-amber-300 cursor-pointer select-none"
              >
                ↺ Tilt L
              </button>
              {onFreecamTiltChange && (
                <button
                  type="button"
                  aria-label="Reset camera tilt"
                  title="Reset camera tilt to 0°"
                  onClick={() => onFreecamTiltChange(0)}
                  className="px-2 py-1.5 bg-stone-900/90 hover:bg-stone-800 border border-stone-700 rounded-md text-xs font-mono-num font-bold text-stone-200 cursor-pointer select-none"
                >
                  {Math.round(liveFreecamTilt)}°
                </button>
              )}
              <button
                type="button"
                aria-label="Rotate camera right"
                title="Hold to rotate camera right (360°)"
                {...holdFreecamProps('tiltRight')}
                className="px-2 py-1.5 bg-stone-950/90 hover:bg-stone-800 active:bg-amber-400 active:text-stone-950 border border-stone-700 rounded-md text-xs font-bold text-amber-300 cursor-pointer select-none"
              >
                Tilt R ↻
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(-0.34);
                  onFreecamKey('zoomOut', true);
                }}
                onPointerUp={() => onFreecamKey('zoomOut', false)}
                onPointerCancel={() => onFreecamKey('zoomOut', false)}
                onPointerLeave={() => onFreecamKey('zoomOut', false)}
                className="px-2.5 py-1.5 bg-stone-950/90 hover:bg-stone-800 border border-stone-700 rounded-md text-xs font-bold text-stone-100 cursor-pointer select-none"
              >
                Zoom -
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onFreecamZoomStep(0.34);
                  onFreecamKey('zoomIn', true);
                }}
                onPointerUp={() => onFreecamKey('zoomIn', false)}
                onPointerCancel={() => onFreecamKey('zoomIn', false)}
                onPointerLeave={() => onFreecamKey('zoomIn', false)}
                className="px-2.5 py-1.5 bg-amber-400 hover:bg-amber-300 border border-amber-300 rounded-md text-xs font-bold text-stone-950 cursor-pointer select-none"
              >
                Zoom +
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
