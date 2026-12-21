import React, { useEffect, useRef, useState } from 'react';
import { MtbHubConfig } from '../game/types';
import { beginFullscreenPopupGuard } from '../game/fullscreen';
import {
  DEFAULT_HUB_GAIN,
  DEFAULT_HUB_REF_SPEED_KMH,
  MAX_CUSTOM_HUB_DURATION_SEC,
  MAX_HUB_GAIN,
  MAX_HUB_REF_SPEED_KMH,
  MIN_HUB_GAIN,
  MIN_HUB_REF_SPEED_KMH,
  clampCustomHubWindow,
  computeCustomHubDynamicParams,
  createCustomHubId,
  deleteCustomHubAudioBlob,
  encodeAudioBufferSliceToWav,
  normalizeMtbHubConfig,
  saveCustomHubAudioBlob,
} from '../game/hubSound';
import { SPEED_CALIBRATION_RATIO } from '../game/environmentMath';

interface MtbHubPanelProps {
  hubConfig: MtbHubConfig;
  onChangeHub: (next: MtbHubConfig) => void;
  onRegisterCustomHubBlob: (id: string, blob: Blob) => Promise<void> | void;
  onPreviewHubSpeed: (speedKmh: number) => void;
  onStopHubPreview: () => void;
}

interface PendingTrimSource {
  buffer: AudioBuffer;
  fileName: string;
  totalDurationSec: number;
  startSec: number;
}

export const MtbHubPanel: React.FC<MtbHubPanelProps> = ({
  hubConfig,
  onChangeHub,
  onRegisterCustomHubBlob,
  onPreviewHubSpeed,
  onStopHubPreview,
}) => {
  const normalized = normalizeMtbHubConfig(hubConfig);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pendingTrim, setPendingTrim] = useState<PendingTrimSource | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);

  // Microphone recording (capped strictly at 10s)
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordIntervalRef = useRef<number | null>(null);

  // Interactive Coasting & Fall-Off Preview
  const [testSpeedKmh, setTestSpeedKmh] = useState<number>(36);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isFalloffSweeping, setIsFalloffSweeping] = useState(false);
  const sweepRafRef = useRef<number | null>(null);

  const dynParams = computeCustomHubDynamicParams({
    isMtb: true,
    isPedaling: false,
    speedMps: testSpeedKmh / (3.6 * SPEED_CALIBRATION_RATIO),
    gain: normalized.gain,
    referenceSpeedKmh: normalized.referenceSpeedKmh,
  });

  const stopSweep = () => {
    if (sweepRafRef.current !== null) {
      cancelAnimationFrame(sweepRafRef.current);
      sweepRafRef.current = null;
    }
    setIsFalloffSweeping(false);
  };

  useEffect(() => {
    if (isPreviewPlaying) {
      onPreviewHubSpeed(testSpeedKmh);
    }
  }, [isPreviewPlaying, testSpeedKmh, normalized.mode, normalized.customSoundId, normalized.gain, normalized.referenceSpeedKmh, onPreviewHubSpeed]);

  useEffect(() => {
    return () => {
      stopSweep();
      if (recordTimerRef.current !== null) window.clearTimeout(recordTimerRef.current);
      if (recordIntervalRef.current !== null) window.clearInterval(recordIntervalRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      onStopHubPreview();
    };
  }, [onStopHubPreview]);

  const decodeAudioBlob = async (blob: Blob): Promise<AudioBuffer> => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio decoding is not supported on this browser.');
    }
    const ctx = new AudioCtx();
    try {
      const arrayBuf = await blob.arrayBuffer();
      return await ctx.decodeAudioData(arrayBuf.slice(0));
    } finally {
      await ctx.close().catch(() => {});
    }
  };

  const applySlicedBuffer = async (
    buffer: AudioBuffer,
    fileName: string,
    startSec: number,
    replacePrevId: string | null
  ) => {
    const { blob, durationSec } = encodeAudioBufferSliceToWav(
      buffer,
      startSec,
      MAX_CUSTOM_HUB_DURATION_SEC
    );
    const id = createCustomHubId();
    await saveCustomHubAudioBlob(id, blob);
    await onRegisterCustomHubBlob(id, blob);
    if (replacePrevId && replacePrevId !== id) {
      void deleteCustomHubAudioBlob(replacePrevId);
    }
    onChangeHub(
      normalizeMtbHubConfig({
        ...normalized,
        mode: 'custom',
        customSoundId: id,
        customSoundName: fileName.replace(/\.[^.]+$/, '').slice(0, 48) || 'Custom Hub',
        durationSec,
      })
    );
    setStatusMessage(
      buffer.duration > MAX_CUSTOM_HUB_DURATION_SEC
        ? `Trimmed to ${durationSec.toFixed(1)}s (${startSec.toFixed(1)}s–${(
            startSec + durationSec
          ).toFixed(1)}s of ${buffer.duration.toFixed(1)}s clip).`
        : `Loaded ${durationSec.toFixed(1)}s custom freehub sound.`
    );
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setIsDecoding(true);
    try {
      const decoded = await decodeAudioBlob(file);
      if (decoded.duration <= 0.05) {
        throw new Error('Audio clip is too short to use as a freehub loop.');
      }
      const win = clampCustomHubWindow(decoded.duration, 0);
      if (decoded.duration > MAX_CUSTOM_HUB_DURATION_SEC) {
        setPendingTrim({
          buffer: decoded,
          fileName: file.name,
          totalDurationSec: decoded.duration,
          startSec: win.startSec,
        });
      } else {
        setPendingTrim(null);
      }
      await applySlicedBuffer(decoded, file.name, win.startSec, normalized.customSoundId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not decode that audio file. Try WAV, MP3, OGG, or M4A.'
      );
    } finally {
      setIsDecoding(false);
    }
  };

  const handleTrimWindowChange = async (nextStart: number) => {
    if (!pendingTrim) return;
    const win = clampCustomHubWindow(pendingTrim.totalDurationSec, nextStart);
    setPendingTrim({ ...pendingTrim, startSec: win.startSec });
  };

  const handleApplyTrimWindow = async () => {
    if (!pendingTrim) return;
    setErrorMessage(null);
    setIsDecoding(true);
    try {
      await applySlicedBuffer(
        pendingTrim.buffer,
        pendingTrim.fileName,
        pendingTrim.startSec,
        normalized.customSoundId
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to trim audio.');
    } finally {
      setIsDecoding(false);
    }
  };

  const stopMicRecording = () => {
    if (recordTimerRef.current !== null) {
      window.clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordIntervalRef.current !== null) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
  };

  const startMicRecording = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMessage('Microphone recording is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        const rawBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (rawBlob.size === 0) return;
        setIsDecoding(true);
        try {
          const decoded = await decodeAudioBlob(rawBlob);
          setPendingTrim(null);
          await applySlicedBuffer(decoded, 'Mic Recording', 0, normalized.customSoundId);
        } catch {
          setErrorMessage('Could not process recorded hub audio.');
        } finally {
          setIsDecoding(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      const startedAt = performance.now();
      setRecordElapsedSec(0);
      recordIntervalRef.current = window.setInterval(() => {
        const sec = Math.min(MAX_CUSTOM_HUB_DURATION_SEC, (performance.now() - startedAt) / 1000);
        setRecordElapsedSec(sec);
      }, 100);
      recordTimerRef.current = window.setTimeout(() => {
        stopMicRecording();
      }, MAX_CUSTOM_HUB_DURATION_SEC * 1000);
    } catch {
      setErrorMessage('Microphone permission denied or unavailable.');
      setIsRecording(false);
    }
  };

  const handleTogglePreview = () => {
    stopSweep();
    if (isPreviewPlaying) {
      setIsPreviewPlaying(false);
      onStopHubPreview();
    } else {
      const nextSpeed = testSpeedKmh < 5 ? 36 : testSpeedKmh;
      setTestSpeedKmh(nextSpeed);
      setIsPreviewPlaying(true);
      onPreviewHubSpeed(nextSpeed);
    }
  };

  const handleTestFalloffSweep = () => {
    stopSweep();
    setIsPreviewPlaying(true);
    setIsFalloffSweeping(true);
    const startSpeed = 68;
    const durationMs = 3800;
    const t0 = performance.now();

    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / durationMs);
      // Ease-out deceleration curve simulating coasting down to zero
      const speed = Math.round(startSpeed * Math.pow(1 - u, 1.35) * 10) / 10;
      setTestSpeedKmh(speed);
      onPreviewHubSpeed(speed);
      if (u < 1) {
        sweepRafRef.current = requestAnimationFrame(step);
      } else {
        sweepRafRef.current = null;
        setIsFalloffSweeping(false);
        setIsPreviewPlaying(false);
        onStopHubPreview();
      }
    };
    sweepRafRef.current = requestAnimationFrame(step);
  };

  const hasCustomSound = Boolean(normalized.customSoundId);

  return (
    <div className="mt-2.5 space-y-3" data-testid="mtb-hub-panel">
      {/* Mode selector + Quick summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            onChangeHub({ ...normalized, mode: 'stock' });
          }}
          className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
            normalized.mode === 'stock'
              ? 'bg-stone-800 border-amber-400 text-white'
              : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-xs sm:text-sm text-stone-100">
              Stock 72-POE Ratchet
            </span>
            {normalized.mode === 'stock' && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Active
              </span>
            )}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">
            Built-in crisp metallic pawl synthesis with speed &amp; slowdown roll-off
          </div>
        </button>

        <button
          type="button"
          disabled={!hasCustomSound}
          onClick={() => {
            if (!hasCustomSound) return;
            setErrorMessage(null);
            onChangeHub({ ...normalized, mode: 'custom' });
          }}
          className={`text-left p-2.5 rounded-lg border transition-colors ${
            !hasCustomSound
              ? 'bg-stone-900/40 border-stone-800/70 text-stone-500 cursor-not-allowed'
              : normalized.mode === 'custom'
              ? 'bg-stone-800 border-amber-400 text-white cursor-pointer'
              : 'bg-stone-900/80 border-stone-800 text-stone-300 hover:border-stone-600 cursor-pointer'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-xs sm:text-sm text-stone-100 truncate">
              {hasCustomSound ? normalized.customSoundName || 'Custom Hub' : 'Custom Hub Sound'}
            </span>
            {normalized.mode === 'custom' && hasCustomSound ? (
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 shrink-0">
                {normalized.durationSec.toFixed(1)}s Active
              </span>
            ) : (
              <span className="text-[10px] font-mono-num uppercase tracking-wider text-stone-400 shrink-0">
                Max {MAX_CUSTOM_HUB_DURATION_SEC}s
              </span>
            )}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5 truncate">
            {hasCustomSound
              ? `${normalized.durationSec.toFixed(1)}s loop · Speed pitch + slowdown fall-off DSP`
              : 'Upload or record an audio clip (max 10s)'}
          </div>
        </button>
      </div>

      {/* Upload / Record Custom Hub Clip (Strictly <= 10s) */}
      <div className="p-2.5 rounded-lg bg-stone-900/90 border border-stone-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Replace Hub Audio (Max {MAX_CUSTOM_HUB_DURATION_SEC}s)
            </div>
            <div className="text-[11px] text-stone-400">
              Clips longer than {MAX_CUSTOM_HUB_DURATION_SEC}s are trimmed. Only plays when MTB is coasting (not pedaling).
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm"
              className="hidden"
              onChange={handleFilePicked}
              aria-label="Upload custom MTB hub audio file"
            />
            <button
              type="button"
              disabled={isDecoding || isRecording}
              onClick={() => {
                beginFullscreenPopupGuard(document.documentElement, 15000);
                fileInputRef.current?.click();
              }}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDecoding ? 'Processing…' : 'Upload Audio'}
            </button>

            <button
              type="button"
              disabled={isDecoding}
              onClick={isRecording ? stopMicRecording : startMicRecording}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                isRecording
                  ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                  : 'bg-stone-800 hover:bg-stone-700 border-stone-600 text-stone-100'
              }`}
            >
              {isRecording
                ? `Stop (${recordElapsedSec.toFixed(1)}s / ${MAX_CUSTOM_HUB_DURATION_SEC}s)`
                : 'Record Mic (10s)'}
            </button>

            {hasCustomSound && (
              <button
                type="button"
                onClick={() => {
                  if (normalized.customSoundId) {
                    void deleteCustomHubAudioBlob(normalized.customSoundId);
                  }
                  setPendingTrim(null);
                  setStatusMessage('Reverted to Stock 72-POE hub.');
                  onChangeHub({
                    ...normalized,
                    mode: 'stock',
                    customSoundId: null,
                    customSoundName: '',
                    durationSec: 0,
                  });
                }}
                className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 transition-colors cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        {pendingTrim && pendingTrim.totalDurationSec > MAX_CUSTOM_HUB_DURATION_SEC && (
          <div className="pt-2 border-t border-stone-800 flex flex-wrap items-center gap-2">
            <label
              htmlFor="hub-trim-window"
              className="text-[11px] font-semibold text-amber-300 whitespace-nowrap"
            >
              10s Slice Start ({pendingTrim.startSec.toFixed(1)}s–
              {Math.min(
                pendingTrim.totalDurationSec,
                pendingTrim.startSec + MAX_CUSTOM_HUB_DURATION_SEC
              ).toFixed(1)}
              s / {pendingTrim.totalDurationSec.toFixed(1)}s):
            </label>
            <input
              id="hub-trim-window"
              type="range"
              min={0}
              max={Math.max(0, pendingTrim.totalDurationSec - MAX_CUSTOM_HUB_DURATION_SEC)}
              step={0.1}
              value={pendingTrim.startSec}
              onChange={(e) => void handleTrimWindowChange(parseFloat(e.target.value))}
              className="flex-1 min-w-[140px] accent-amber-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => void handleApplyTrimWindow()}
              disabled={isDecoding}
              className="px-2.5 py-1 text-[11px] font-bold rounded bg-emerald-500 hover:bg-emerald-400 text-stone-950 cursor-pointer"
            >
              Apply 10s Slice
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="text-[11px] text-emerald-300 font-medium">{statusMessage}</div>
        )}
        {errorMessage && (
          <div className="text-[11px] text-rose-400 font-medium">{errorMessage}</div>
        )}
      </div>

      {/* Dynamics Calibration & Real-time Coast / Fall-off Tester */}
      <div className="p-2.5 rounded-lg bg-stone-900/90 border border-stone-800 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="hub-gain-range"
              className="text-xs font-medium text-stone-300 whitespace-nowrap"
            >
              Hub Gain:
            </label>
            <input
              id="hub-gain-range"
              type="range"
              min={MIN_HUB_GAIN}
              max={MAX_HUB_GAIN}
              step={0.05}
              value={normalized.gain}
              onChange={(e) =>
                onChangeHub({ ...normalized, gain: parseFloat(e.target.value) || DEFAULT_HUB_GAIN })
              }
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-mono-num font-bold text-amber-300 min-w-[40px] text-right">
              {Math.round(normalized.gain * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="hub-ref-speed-range"
              className="text-xs font-medium text-stone-300 whitespace-nowrap"
            >
              Base Speed:
            </label>
            <input
              id="hub-ref-speed-range"
              type="range"
              min={MIN_HUB_REF_SPEED_KMH}
              max={MAX_HUB_REF_SPEED_KMH}
              step={1}
              value={normalized.referenceSpeedKmh}
              onChange={(e) =>
                onChangeHub({
                  ...normalized,
                  referenceSpeedKmh: parseInt(e.target.value, 10) || DEFAULT_HUB_REF_SPEED_KMH,
                })
              }
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-mono-num font-bold text-amber-300 min-w-[54px] text-right">
              {normalized.referenceSpeedKmh} km/h
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-stone-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePreview}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-display font-bold rounded-lg border transition-colors cursor-pointer ${
              isPreviewPlaying && !isFalloffSweeping
                ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                : 'bg-stone-800 hover:bg-stone-700 border-stone-600 text-stone-100'
            }`}
          >
            {isPreviewPlaying && !isFalloffSweeping ? 'Stop Coast Test' : 'Test Coast Sound'}
          </button>

          <button
            type="button"
            onClick={handleTestFalloffSweep}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-display font-bold rounded-lg border transition-colors cursor-pointer ${
              isFalloffSweeping
                ? 'bg-amber-400 border-amber-300 text-stone-950'
                : 'bg-stone-800 hover:bg-stone-700 border-amber-500/50 text-amber-300'
            }`}
          >
            {isFalloffSweeping ? 'Sweeping Fall-Off…' : 'Test Slowing Fall-Off (68 → 0)'}
          </button>

          <div className="flex-1 min-w-[160px] flex items-center gap-2">
            <input
              type="range"
              aria-label="Preview coast speed in km/h"
              min={0}
              max={75}
              step={1}
              value={testSpeedKmh}
              onChange={(e) => {
                stopSweep();
                setTestSpeedKmh(parseFloat(e.target.value));
              }}
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-mono-num font-bold text-stone-100 min-w-[56px] text-right">
              {testSpeedKmh.toFixed(0)} km/h
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-stone-400">
          <span>
            Rate:{' '}
            <strong className="text-stone-200">{dynParams.playbackRate.toFixed(2)}×</strong>
          </span>
          <span>
            Low-Pass Filter:{' '}
            <strong className="text-stone-200">{dynParams.lowpassHz.toLocaleString()} Hz</strong>
          </span>
          <span>
            Fall-Off Level:{' '}
            <strong className="text-stone-200">{Math.round(dynParams.volume * 100)}%</strong>
          </span>
        </div>
      </div>
    </div>
  );
};
