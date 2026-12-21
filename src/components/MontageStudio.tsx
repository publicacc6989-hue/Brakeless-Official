import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MONTAGE_DOF,
  MAX_MONTAGE_DURATION_SEC,
  MIN_MONTAGE_DOF,
  MIN_MONTAGE_DURATION_SEC,
  MONTAGE_EASING_OPTIONS,
  MONTAGE_PORTRAIT_RESOLUTIONS,
  MontageEasing,
  MontageKeyframe,
  MontagePortraitResolution,
  clampMontageDof,
  clampMontageTimestamp,
  clampMontageTotalDuration,
  computePortraitMatteFrame,
  sortMontageKeyframes,
} from '../game/montageMath';
import { MontageRecordingResult } from '../game/montageRecorder';
import { triggerProtectedDownload } from '../game/fullscreen';

export interface MontageExportArtifact {
  url: string;
  filename: string;
  result: MontageRecordingResult;
}

interface MontageStudioProps {
  keyframes: MontageKeyframe[];
  totalDurationSec: number;
  playheadSec: number;
  selectedKeyframeId: string | null;
  riderHidden: boolean;
  canHideRider: boolean;
  portraitMode: boolean;
  portraitResolution: MontagePortraitResolution;
  freecamDof: number;
  followBike?: boolean;
  isPreviewing: boolean;
  previewTimeSec: number;
  isRecording: boolean;
  recordProgress01: number;
  recordTimeSec: number;
  recordTotalSec: number;
  lastExport: MontageExportArtifact | null;
  errorMessage: string | null;
  onTogglePortrait: () => void;
  onPortraitResolutionChange: (res: MontagePortraitResolution) => void;
  onFreecamDofChange: (dof: number) => void;
  onToggleFollowBike?: () => void;
  onToggleRiderHidden: () => void;
  onTotalDurationChange: (sec: number) => void;
  onScrubTime: (sec: number) => void;
  onSelectKeyframe: (id: string) => void;
  onAddKeyframe: (timeSec?: number) => void;
  onUpdateKeyframePose: (id: string) => void;
  onUpdateKeyframeConfig: (
    id: string,
    patch: Partial<
      Pick<MontageKeyframe, 'timeSec' | 'durationSec' | 'easing' | 'tilt' | 'dof' | 'followTarget'>
    >
  ) => void;
  onDeleteKeyframe: (id: string) => void;
  onJumpToKeyframe: (kf: MontageKeyframe) => void;
  onClearKeyframes: () => void;
  onTogglePreview: () => void;
  onStartRecord: () => void;
  onCancelRecord: () => void;
  onCapturePhoto: (format: 'landscape' | 'portrait') => void;
  onDismissExport: () => void;
  onClose: () => void;
  replayActive?: boolean;
  replayTimeSec?: number;
  replayDurationSec?: number;
  replayTrimStartSec?: number;
  replayTrimEndSec?: number;
  onReplayTrimChange?: (
    startSec: number,
    endSec: number,
    previewSeekSec?: number,
    anchor?: 'start' | 'end'
  ) => void;
  onMatchDurationToReplayTrim?: () => void;
}

const DURATION_PRESETS = [5, 10, 15, 30] as const;

export const MontageStudio: React.FC<MontageStudioProps> = ({
  keyframes,
  totalDurationSec,
  playheadSec,
  selectedKeyframeId,
  riderHidden,
  canHideRider,
  portraitMode,
  portraitResolution,
  freecamDof,
  followBike = false,
  isPreviewing,
  previewTimeSec,
  isRecording,
  recordProgress01,
  recordTimeSec,
  recordTotalSec,
  lastExport,
  errorMessage,
  onTogglePortrait,
  onPortraitResolutionChange,
  onFreecamDofChange,
  onToggleFollowBike,
  onToggleRiderHidden,
  onTotalDurationChange,
  onScrubTime,
  onSelectKeyframe,
  onAddKeyframe,
  onUpdateKeyframePose,
  onUpdateKeyframeConfig,
  onDeleteKeyframe,
  onJumpToKeyframe,
  onClearKeyframes,
  onTogglePreview,
  onStartRecord,
  onCancelRecord,
  onCapturePhoto,
  onDismissExport,
  onClose,
  replayActive = false,
  replayTimeSec = 0,
  replayDurationSec = 0,
  replayTrimStartSec = 0,
  replayTrimEndSec = 0,
  onReplayTrimChange,
  onMatchDurationToReplayTrim,
}) => {
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [showVideoPlayer, setShowVideoPlayer] = useState(false);
  const [timelineExpanded, setTimelineExpanded] = useState(true);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<{ type: 'playhead' } | { type: 'keyframe'; id: string } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const totalDuration = clampMontageTotalDuration(totalDurationSec);
  const sortedKeyframes = useMemo(() => sortMontageKeyframes(keyframes), [keyframes]);
  const activeTime = isPreviewing ? previewTimeSec : playheadSec;
  const activePlayheadRatio = Math.max(0, Math.min(1, activeTime / Math.max(0.01, totalDuration)));

  const selectedIndex = sortedKeyframes.findIndex((k) => k.id === selectedKeyframeId);
  const selectedKf =
    selectedIndex >= 0
      ? sortedKeyframes[selectedIndex]
      : sortedKeyframes[sortedKeyframes.length - 1] ?? null;

  const clientXToTime = useCallback(
    (clientX: number): number => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Number(clampMontageTimestamp(ratio * totalDuration, totalDuration).toFixed(2));
    },
    [totalDuration]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragModeRef.current;
      if (!drag) return;
      const t = clientXToTime(e.clientX);
      if (drag.type === 'playhead') {
        onScrubTime(t);
      } else {
        onUpdateKeyframeConfig(drag.id, { timeSec: t });
        onScrubTime(t);
      }
    };
    const onPointerUp = () => {
      dragModeRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [clientXToTime, onScrubTime, onUpdateKeyframeConfig]);

  const tickMarks = useMemo(() => {
    const step = totalDuration <= 6 ? 1 : totalDuration <= 15 ? 2.5 : 5;
    const out: number[] = [];
    for (let t = 0; t <= totalDuration + 0.001; t += step) {
      out.push(Number(Math.min(totalDuration, t).toFixed(1)));
    }
    if (out[out.length - 1] !== totalDuration) {
      out.push(Number(totalDuration.toFixed(1)));
    }
    return out;
  }, [totalDuration]);

  const portraitDims =
    MONTAGE_PORTRAIT_RESOLUTIONS[portraitResolution] ?? MONTAGE_PORTRAIT_RESOLUTIONS['1080x1920'];
  const matte = portraitMode ? computePortraitMatteFrame(viewport.w, viewport.h) : null;
  const hideDockForShoot = isPreviewing || isRecording;

  return (
    <>
      {/* Portrait 9:16 Darkened Framing Mask */}
      {portraitMode && matte && (
        <div
          data-testid="portrait-frame-overlay"
          className="fixed inset-0 z-[5] pointer-events-none flex items-center justify-center"
        >
          {matte.barHorizontalPx > 0 && (
            <>
              <div
                data-testid="portrait-matte-left"
                className="fixed top-0 bottom-0 left-0 bg-black/75"
                style={{ width: `${matte.barHorizontalPx}px` }}
              />
              <div
                data-testid="portrait-matte-right"
                className="fixed top-0 bottom-0 right-0 bg-black/75"
                style={{ width: `${matte.barHorizontalPx}px` }}
              />
            </>
          )}
          {matte.barVerticalPx > 0 && (
            <>
              <div
                data-testid="portrait-matte-top"
                className="fixed top-0 left-0 right-0 bg-black/75"
                style={{ height: `${matte.barVerticalPx}px` }}
              />
              <div
                data-testid="portrait-matte-bottom"
                className="fixed bottom-0 left-0 right-0 bg-black/75"
                style={{ height: `${matte.barVerticalPx}px` }}
              />
            </>
          )}

          <div
            data-testid="portrait-frame-window"
            className="relative border border-amber-400/75"
            style={{ width: `${matte.frameWidth}px`, height: `${matte.frameHeight}px` }}
          >
            <div className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-stone-950/85 border border-amber-400/60 text-[10px] font-display font-bold tracking-wider text-amber-300 whitespace-nowrap">
              9:16 · {portraitDims.label}
              {freecamDof > 0.005 ? ` · DOF ${clampMontageDof(freecamDof).toFixed(2)}` : ''}
            </div>
            <div className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-amber-400" />
            <div className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-amber-400" />
            <div className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-amber-400" />
            <div className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-amber-400" />
          </div>
        </div>
      )}

      {/* Minimal Playback / Recording Status Bar OR CapCut-Style Timeline Dock */}
      {hideDockForShoot ? (
        <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div className="bg-stone-950/92 border border-stone-700 rounded-xl px-3.5 py-1.5 shadow-2xl flex items-center gap-2.5">
            {isRecording ? (
              <>
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <div className="text-[11px] font-mono-num text-stone-100 whitespace-nowrap">
                  REC {portraitMode ? portraitDims.label : '1920×1080'} · {recordTimeSec.toFixed(1)}/{recordTotalSec.toFixed(1)}s (
                  {Math.round(recordProgress01 * 100)}%)
                </div>
                <button
                  type="button"
                  onClick={onCancelRecord}
                  className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[11px] font-semibold text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <div className="text-[11px] font-mono-num text-stone-100 whitespace-nowrap">
                  PREVIEW · {previewTimeSec.toFixed(1)}s / {totalDuration.toFixed(1)}s
                </div>
                <button
                  type="button"
                  onClick={onTogglePreview}
                  className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-bold cursor-pointer"
                >
                  Stop
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          data-testid="montage-studio-dock"
          className="fixed bottom-[136px] min-[560px]:bottom-2 left-1/2 -translate-x-1/2 z-30 w-[212px] sm:w-[240px] md:w-[270px] max-w-[calc(100%-0.5rem)] pointer-events-auto"
        >
          <div className="bg-stone-950/95 border border-stone-800 rounded-lg p-1.5 shadow-2xl space-y-1 max-h-[46dvh] overflow-y-auto">
            {/* Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display text-[10px] font-bold tracking-wider text-amber-400">
                  MONTAGE
                </span>
                <span className="text-[9px] font-mono-num text-stone-300 whitespace-nowrap">
                  {activeTime.toFixed(1)}/{totalDuration.toFixed(0)}s · {sortedKeyframes.length}KF
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {onToggleFollowBike && (
                  <button
                    type="button"
                    data-testid="montage-follow-bike-btn"
                    aria-pressed={followBike}
                    onClick={onToggleFollowBike}
                    title="Stick camera to bike/character while letting you move around and face any direction"
                    className={`px-1.5 py-0.5 rounded border text-[9px] sm:text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      followBike
                        ? 'bg-emerald-400 border-emerald-300 text-stone-950 font-bold'
                        : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-200'
                    }`}
                  >
                    {followBike ? 'Follow ON' : 'Follow Bike'}
                  </button>
                )}

                {canHideRider && (
                  <button
                    type="button"
                    aria-pressed={riderHidden}
                    onClick={onToggleRiderHidden}
                    title="Toggle rider rig visibility (places bike on rear-hub stand when hidden)"
                    className={`px-1.5 py-0.5 rounded border text-[9px] sm:text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      riderHidden
                        ? 'bg-sky-400 border-sky-300 text-stone-950 font-bold'
                        : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-200'
                    }`}
                  >
                    {riderHidden ? 'No Rider' : 'Hide Rider'}
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={portraitMode}
                  onClick={onTogglePortrait}
                  title={`Toggle 9:16 portrait matte frame & ${portraitDims.label} recording`}
                  className={`px-1.5 py-0.5 rounded border text-[9px] sm:text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    portraitMode
                      ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                      : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-200'
                  }`}
                >
                  9:16
                </button>

                {portraitMode && (
                  <div className="flex items-center gap-0.5" role="group" aria-label="9:16 resolution">
                    {(['1080x1920', '720x1280'] as const).map((resId) => {
                      const opt = MONTAGE_PORTRAIT_RESOLUTIONS[resId];
                      const active = portraitResolution === resId;
                      return (
                        <button
                          key={resId}
                          type="button"
                          aria-pressed={active}
                          data-testid={`portrait-res-${resId}`}
                          onClick={() => onPortraitResolutionChange(resId)}
                          title={`Set 9:16 export resolution to ${opt.label} pixels`}
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-num transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-emerald-400 border-emerald-300 text-stone-950 font-bold'
                              : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-300'
                          }`}
                        >
                          {resId === '1080x1920' ? '1080×1920' : '720×1280'}
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onAddKeyframe(playheadSec)}
                  title="Place keyframe diamond at current playhead time"
                  className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[9px] sm:text-[10px] font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  + KF
                </button>

                <button
                  type="button"
                  disabled={sortedKeyframes.length < 2}
                  onClick={onTogglePreview}
                  className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[9px] sm:text-[10px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Play
                </button>

                <button
                  type="button"
                  disabled={sortedKeyframes.length < 2}
                  onClick={onStartRecord}
                  className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 border border-rose-400/70 text-[9px] sm:text-[10px] font-display font-bold tracking-wider text-white cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Rec
                </button>

                <button
                  type="button"
                  onClick={() => onCapturePhoto('landscape')}
                  title="Capture high-resolution 16:9 Landscape photo"
                  className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[9px] sm:text-[10px] font-semibold text-sky-300 cursor-pointer whitespace-nowrap"
                >
                  📷 16:9
                </button>

                <button
                  type="button"
                  onClick={() => onCapturePhoto('portrait')}
                  title="Capture HD 9:16 Portrait photo (1080×1920)"
                  className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[9px] sm:text-[10px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap"
                >
                  📱 9:16
                </button>

                <button
                  type="button"
                  aria-label={timelineExpanded ? 'Collapse timeline' : 'Expand timeline'}
                  onClick={() => setTimelineExpanded((v) => !v)}
                  className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[9px] font-bold text-stone-300 cursor-pointer"
                >
                  {timelineExpanded ? '▾' : '▸'}
                </button>

                {sortedKeyframes.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearKeyframes}
                    className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[9px] text-stone-400 hover:text-stone-200 cursor-pointer"
                    title="Clear all keyframes"
                  >
                    Clr
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Montage Studio"
                  className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[9px] sm:text-[10px] font-semibold text-stone-300 cursor-pointer"
                >
                  ×
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="px-2 py-1 rounded bg-rose-950/90 border border-rose-500/60 text-[11px] text-rose-200">
                {errorMessage}
              </div>
            )}

            {lastExport && (
              <div
                data-testid="montage-export-ready"
                className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-emerald-950/85 border border-emerald-500/60 text-[10px] sm:text-[11px]"
              >
                <div className="text-emerald-200 font-medium truncate">
                  {lastExport.result.width}×{lastExport.result.height} ·{' '}
                  {(lastExport.result.blob.size / 1024).toFixed(0)} KB ({lastExport.result.codecLabel})
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowVideoPlayer((prev) => !prev)}
                    className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-emerald-200 font-semibold cursor-pointer"
                  >
                    {showVideoPlayer ? 'Hide' : 'Watch'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerProtectedDownload({
                        url: lastExport.url,
                        blob: lastExport.result.blob,
                        filename: lastExport.filename,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-bold cursor-pointer"
                  >
                    Save MP4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowVideoPlayer(false);
                      onDismissExport();
                    }}
                    className="px-1 py-0.5 text-stone-400 hover:text-stone-200 cursor-pointer"
                    aria-label="Dismiss export banner"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}

            {showVideoPlayer && lastExport && (
              <div className="flex justify-center bg-black rounded-lg p-1.5 border border-stone-800">
                <video
                  src={lastExport.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="max-h-36 rounded"
                />
              </div>
            )}

            {/* CapCut-Style Interactive Timeline */}
            {timelineExpanded && (
              <div className="space-y-1.5 pt-1 border-t border-stone-800/80">
                {/* Video Length Row (1s - 30s) */}
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                  <div className="flex items-center gap-1">
                    <span className="text-stone-400 font-semibold">Len:</span>
                    <input
                      type="range"
                      aria-label="Montage duration seconds"
                      min={MIN_MONTAGE_DURATION_SEC}
                      max={MAX_MONTAGE_DURATION_SEC}
                      step={1}
                      value={totalDuration}
                      onChange={(e) => onTotalDurationChange(Number(e.target.value))}
                      className="w-16 sm:w-20 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-num font-bold text-amber-300 w-6">
                      {totalDuration.toFixed(0)}s
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onTotalDurationChange(preset)}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num cursor-pointer ${
                          Math.round(totalDuration) === preset
                            ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {preset}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Camera Lens Depth of Field Row (0.00 - 1.00) */}
                <div className="flex items-center justify-between gap-1.5 text-[9px]">
                  <span className="text-stone-400 font-semibold whitespace-nowrap">
                    Lens DOF:
                  </span>
                  <input
                    type="range"
                    data-testid="montage-live-dof-slider"
                    aria-label="Live camera depth of field"
                    min={MIN_MONTAGE_DOF}
                    max={MAX_MONTAGE_DOF}
                    step={0.01}
                    value={clampMontageDof(freecamDof)}
                    onChange={(e) => onFreecamDofChange(parseFloat(e.target.value))}
                    className="flex-1 min-w-0 accent-indigo-400 cursor-pointer"
                  />
                  <span className="font-mono-num font-bold text-indigo-300 w-7 text-right">
                    {clampMontageDof(freecamDof).toFixed(2)}
                  </span>
                </div>

                {/* Linked Replay Start/End Trim Window */}
                {replayActive && replayDurationSec > 0 && onReplayTrimChange && (
                  <div
                    data-testid="montage-replay-trim-panel"
                    className="px-1.5 py-1 rounded bg-stone-900/90 border border-stone-800 space-y-1 text-[9px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-sky-300 whitespace-nowrap">
                        Clip In–Out
                      </span>
                      <span className="font-mono-num text-stone-300 whitespace-nowrap">
                        {Math.max(0, replayTrimEndSec - replayTrimStartSec).toFixed(1)}s /{' '}
                        {replayDurationSec.toFixed(1)}s
                      </span>
                      {onMatchDurationToReplayTrim && (
                        <button
                          type="button"
                          data-testid="montage-trim-fit-btn"
                          onClick={onMatchDurationToReplayTrim}
                          title="Set Montage Len to match trimmed clip duration (1x speed)"
                          className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Fit Len
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-stone-400 shrink-0">In</span>
                        <input
                          type="number"
                          data-testid="montage-trim-start-input"
                          aria-label="Replay trim start seconds"
                          min={0}
                          max={replayDurationSec}
                          step={0.1}
                          value={Number(replayTrimStartSec.toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onReplayTrimChange(val, replayTrimEndSec, val, 'start');
                            }
                          }}
                          className="w-11 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[9px] font-mono-num text-stone-100"
                        />
                        <button
                          type="button"
                          data-testid="montage-trim-set-start-btn"
                          onClick={() =>
                            onReplayTrimChange(replayTimeSec, replayTrimEndSec, replayTimeSec, 'start')
                          }
                          title={`Set In point to current replay time (${replayTimeSec.toFixed(1)}s)`}
                          className="px-1 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200 font-semibold cursor-pointer shrink-0"
                        >
                          Set
                        </button>
                      </div>
                      <div className="flex items-center gap-1 justify-end min-w-0">
                        <span className="text-stone-400 shrink-0">Out</span>
                        <input
                          type="number"
                          data-testid="montage-trim-end-input"
                          aria-label="Replay trim end seconds"
                          min={0}
                          max={replayDurationSec}
                          step={0.1}
                          value={Number(replayTrimEndSec.toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onReplayTrimChange(replayTrimStartSec, val, val, 'end');
                            }
                          }}
                          className="w-11 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[9px] font-mono-num text-stone-100"
                        />
                        <button
                          type="button"
                          data-testid="montage-trim-set-end-btn"
                          onClick={() =>
                            onReplayTrimChange(replayTrimStartSec, replayTimeSec, replayTimeSec, 'end')
                          }
                          title={`Set Out point to current replay time (${replayTimeSec.toFixed(1)}s)`}
                          className="px-1 py-0.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200 font-semibold cursor-pointer shrink-0"
                        >
                          Set
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Ruler + Horizontal Keyframe Line */}
                <div className="relative pt-3 pb-1 px-2 bg-stone-900/90 border border-stone-800 rounded-lg select-none">
                  {/* Tick Labels */}
                  <div className="relative h-3 mb-1 text-[9px] font-mono-num text-stone-500">
                    {tickMarks.map((tick) => {
                      const pct = (tick / totalDuration) * 100;
                      return (
                        <span
                          key={tick}
                          className="absolute -translate-x-1/2"
                          style={{ left: `${pct}%` }}
                        >
                          {tick}s
                        </span>
                      );
                    })}
                  </div>

                  {/* Interactive Scrub Bar */}
                  <div
                    ref={trackRef}
                    data-testid="montage-timeline-track"
                    onPointerDown={(e) => {
                      dragModeRef.current = { type: 'playhead' };
                      onScrubTime(clientXToTime(e.clientX));
                    }}
                    className="relative h-6 rounded bg-stone-950 border border-stone-700/80 cursor-pointer touch-none"
                  >
                    {/* Subtle Grid Lines */}
                    {tickMarks.map((tick) => (
                      <div
                        key={`line-${tick}`}
                        className="absolute top-0 bottom-0 w-px bg-stone-800/80 pointer-events-none"
                        style={{ left: `${(tick / totalDuration) * 100}%` }}
                      />
                    ))}

                    {/* Keyframe Span Highlight */}
                    {sortedKeyframes.length >= 2 && (
                      <div
                        className="absolute top-2.5 bottom-2.5 bg-amber-400/20 border-y border-amber-400/40 pointer-events-none"
                        style={{
                          left: `${((sortedKeyframes[0].timeSec ?? 0) / totalDuration) * 100}%`,
                          width: `${Math.max(
                            0,
                            (((sortedKeyframes[sortedKeyframes.length - 1].timeSec ?? totalDuration) -
                              (sortedKeyframes[0].timeSec ?? 0)) /
                              totalDuration) *
                              100
                          )}%`,
                        }}
                      />
                    )}

                    {/* Playhead Vertical Line */}
                    <div
                      data-testid="montage-playhead"
                      className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none z-10"
                      style={{ left: `${activePlayheadRatio * 100}%` }}
                    >
                      <div className="w-2.5 h-2.5 -ml-[4px] -mt-1.5 rounded-sm bg-white shadow" />
                    </div>

                    {/* Draggable Keyframe Diamonds */}
                    {sortedKeyframes.map((kf, idx) => {
                      const t = clampMontageTimestamp(kf.timeSec ?? 0, totalDuration);
                      const pct = (t / totalDuration) * 100;
                      const isSel = selectedKf?.id === kf.id;
                      return (
                        <button
                          key={kf.id}
                          type="button"
                          title={`KF ${idx + 1} @ ${t.toFixed(2)}s (drag to move, click to jump)`}
                          aria-label={`Keyframe ${idx + 1} at ${t.toFixed(1)}s`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            dragModeRef.current = { type: 'keyframe', id: kf.id };
                            onSelectKeyframe(kf.id);
                            onJumpToKeyframe(kf);
                          }}
                          style={{ left: `${pct}%` }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 border transition-transform cursor-grab active:cursor-grabbing z-20 ${
                            isSel
                              ? 'bg-amber-400 border-white scale-125 shadow-md'
                              : 'bg-sky-400 border-stone-950 hover:scale-110'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Selected Keyframe Controls or Empty Hint */}
                {selectedKf ? (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-stone-900/90 border border-stone-800 text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display font-bold text-amber-400">
                        KF {selectedIndex >= 0 ? selectedIndex + 1 : 1}
                      </span>
                      {selectedKf.followTarget && (
                        <span className="px-1 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[9px] font-semibold text-emerald-300">
                          Follow
                        </span>
                      )}
                      <label className="flex items-center gap-1 text-stone-400">
                        <span>@</span>
                        <input
                          type="number"
                          min={0}
                          max={totalDuration}
                          step={0.1}
                          aria-label="Selected keyframe time seconds"
                          value={Number((selectedKf.timeSec ?? 0).toFixed(2))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              const clamped = clampMontageTimestamp(val, totalDuration);
                              onUpdateKeyframeConfig(selectedKf.id, { timeSec: clamped });
                              onScrubTime(clamped);
                            }
                          }}
                          className="w-12 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] font-mono-num text-stone-100"
                        />
                        <span>s</span>
                      </label>

                      <label className="flex items-center gap-1 text-stone-400">
                        <span>Tilt:</span>
                        <input
                          type="number"
                          min={-360}
                          max={360}
                          step={1}
                          aria-label="Selected keyframe tilt roll degrees"
                          value={Math.round(selectedKf.tilt ?? 0)}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (Number.isFinite(val)) {
                              onUpdateKeyframeConfig(selectedKf.id, {
                                tilt: Math.max(-360, Math.min(360, val)),
                              });
                            }
                          }}
                          className="w-11 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] font-mono-num text-amber-300"
                        />
                        <span>°</span>
                      </label>

                      <label className="flex items-center gap-1 text-stone-400 w-full">
                        <span className="shrink-0">DOF:</span>
                        <input
                          type="range"
                          data-testid="montage-kf-dof-slider"
                          aria-label="Selected keyframe depth of field"
                          min={MIN_MONTAGE_DOF}
                          max={MAX_MONTAGE_DOF}
                          step={0.01}
                          value={clampMontageDof(selectedKf.dof)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateKeyframeConfig(selectedKf.id, {
                                dof: clampMontageDof(val),
                              });
                            }
                          }}
                          className="flex-1 min-w-0 accent-indigo-400 cursor-pointer"
                        />
                        <input
                          type="number"
                          data-testid="montage-kf-dof-input"
                          min={MIN_MONTAGE_DOF}
                          max={MAX_MONTAGE_DOF}
                          step={0.05}
                          aria-label="Selected keyframe depth of field value"
                          value={clampMontageDof(selectedKf.dof)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateKeyframeConfig(selectedKf.id, {
                                dof: clampMontageDof(val),
                              });
                            }
                          }}
                          className="w-12 px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] font-mono-num text-indigo-300"
                        />
                      </label>

                      <select
                        aria-label="Selected keyframe easing"
                        value={selectedKf.easing}
                        onChange={(e) =>
                          onUpdateKeyframeConfig(selectedKf.id, {
                            easing: e.target.value as MontageEasing,
                          })
                        }
                        className="px-1 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] text-stone-100 cursor-pointer"
                      >
                        {MONTAGE_EASING_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onJumpToKeyframe(selectedKf)}
                        className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold cursor-pointer"
                      >
                        Jump
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateKeyframePose(selectedKf.id)}
                        className="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-500/40 text-amber-300 font-semibold cursor-pointer"
                        title="Update selected keyframe pose to current freecam view"
                      >
                        Set View
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteKeyframe(selectedKf.id)}
                        className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-rose-700 text-stone-300 hover:text-white font-bold cursor-pointer"
                        aria-label="Delete selected keyframe"
                      >
                        Del
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] text-stone-400 px-1 leading-snug">
                    Set Clip Length (1–30s), move playhead, position Freecam &amp; click{' '}
                    <span className="text-stone-200 font-semibold">+ KF</span> to add keyframes.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
