import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export interface MontageRecordingResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  frameCount: number;
  durationSec: number;
  codecLabel: string;
}

export interface MontageRecorderSession {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly usingWebCodecs: boolean;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  pushFrame(frameIndex: number): Promise<void>;
  finish(totalDurationSec: number): Promise<MontageRecordingResult>;
  abort(): void;
}

interface EncoderCandidate {
  webCodec: string;
  muxerCodec: 'avc' | 'vp9' | 'av1';
  label: string;
}

const ENCODER_CANDIDATES: EncoderCandidate[] = [
  { webCodec: 'avc1.64002a', muxerCodec: 'avc', label: 'H.264 High' },
  { webCodec: 'avc1.4d002a', muxerCodec: 'avc', label: 'H.264 Main' },
  { webCodec: 'avc1.42002a', muxerCodec: 'avc', label: 'H.264 Baseline' },
  { webCodec: 'avc1.640032', muxerCodec: 'avc', label: 'H.264 High L5' },
  { webCodec: 'avc1.4d001f', muxerCodec: 'avc', label: 'H.264 Main L3.1' },
  { webCodec: 'vp09.00.41.08', muxerCodec: 'vp9', label: 'VP9 MP4' },
  { webCodec: 'av01.0.08M.08', muxerCodec: 'av1', label: 'AV1 MP4' },
];

const MAX_WEBCODECS_QUEUE_SIZE = 2;

export async function waitForEncoderQueueDrain(
  encoder: {
    readonly encodeQueueSize: number;
    readonly state: string;
    ondequeue: ((ev: Event) => unknown) | null;
  },
  maxQueueSize = MAX_WEBCODECS_QUEUE_SIZE,
  shouldStop?: () => boolean
): Promise<void> {
  if (shouldStop?.() || encoder.state !== 'configured' || encoder.encodeQueueSize < maxQueueSize) {
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const prevDequeue = encoder.ondequeue;
    let pollTimer: ReturnType<typeof globalThis.setTimeout> | undefined;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      if (pollTimer !== undefined) {
        globalThis.clearTimeout(pollTimer);
        pollTimer = undefined;
      }
      if (encoder.ondequeue === onDequeue) {
        encoder.ondequeue = prevDequeue ?? null;
      }
      resolve();
    };

    const check = () => {
      if (
        shouldStop?.() ||
        encoder.state !== 'configured' ||
        encoder.encodeQueueSize < maxQueueSize
      ) {
        cleanup();
        return true;
      }
      return false;
    };

    const onDequeue = (ev: Event) => {
      try {
        prevDequeue?.call(encoder, ev);
      } catch {
        // ignore user handler errors
      }
      check();
    };

    encoder.ondequeue = onDequeue;

    const schedulePoll = () => {
      pollTimer = globalThis.setTimeout(() => {
        if (!check()) {
          schedulePoll();
        }
      }, 16);
    };
    schedulePoll();
  });
}

function releaseCanvasBacking(canvas: HTMLCanvasElement): void {
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore
  }
}

async function findSupportedVideoEncoderCandidates(
  width: number,
  height: number,
  fps: number
): Promise<Array<{ candidate: EncoderCandidate; config: VideoEncoderConfig }>> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return [];
  }
  const pixels = width * height;
  const bitrate = pixels >= 1_800_000 ? 10_000_000 : pixels >= 900_000 ? 6_500_000 : 4_000_000;
  const supported: Array<{ candidate: EncoderCandidate; config: VideoEncoderConfig }> = [];

  for (const candidate of ENCODER_CANDIDATES) {
    const baseConfig: VideoEncoderConfig = {
      codec: candidate.webCodec,
      width,
      height,
      bitrate,
      framerate: fps,
      ...(candidate.muxerCodec === 'avc'
        ? { avc: { format: 'avc' as const } }
        : {}),
    };
    const variants: VideoEncoderConfig[] = [
      { ...baseConfig, latencyMode: 'realtime' },
      baseConfig,
    ];
    for (const config of variants) {
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          supported.push({ candidate, config: support.config ?? config });
          break;
        }
      } catch {
        // try next variant/candidate
      }
    }
  }
  return supported;
}

function pickMediaRecorderMime(): { mimeType: string; extension: 'mp4' | 'webm'; label: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' };
  }
  const options: Array<{ mimeType: string; extension: 'mp4' | 'webm'; label: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'H.264 MP4' },
    { mimeType: 'video/mp4;codecs=h264', extension: 'mp4', label: 'H.264 MP4' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM VP9' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM VP8' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  ];
  for (const opt of options) {
    try {
      if (MediaRecorder.isTypeSupported(opt.mimeType)) {
        return opt;
      }
    } catch {
      // continue
    }
  }
  return { mimeType: 'video/webm', extension: 'webm', label: 'WebM' };
}

export async function createMontageRecorderSession(
  width: number,
  height: number,
  fps = 30
): Promise<MontageRecorderSession> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    releaseCanvasBacking(canvas);
    throw new Error('Could not create 2D recording canvas context.');
  }

  const encoderCandidates = await findSupportedVideoEncoderCandidates(width, height, fps);

  for (const { candidate, config } of encoderCandidates) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: candidate.muxerCodec,
        width,
        height,
        frameRate: fps,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (!aborted) {
          muxer.addVideoChunk(chunk, meta);
        }
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    let aborted = false;
    let configured = false;
    try {
      encoder.configure(config);
      configured = encoder.state === 'configured' && !encoderError;
    } catch {
      configured = false;
    }

    if (!configured) {
      try {
        if (encoder.state !== 'closed') encoder.close();
      } catch {
        // ignore
      }
      continue;
    }

    const frameDurationUs = Math.round(1_000_000 / fps);
    let capturedFrames = 0;

    return {
      width,
      height,
      fps,
      usingWebCodecs: true,
      canvas,
      ctx,
      async pushFrame(frameIndex: number): Promise<void> {
        if (aborted) {
          throw new Error('Recording cancelled.');
        }
        if (encoderError) {
          throw encoderError;
        }
        if (encoder.state !== 'configured') {
          throw new Error('Video encoder closed unexpectedly.');
        }

        await waitForEncoderQueueDrain(
          encoder,
          MAX_WEBCODECS_QUEUE_SIZE,
          () => aborted || Boolean(encoderError) || encoder.state !== 'configured'
        );

        if (aborted) {
          throw new Error('Recording cancelled.');
        }
        if (encoderError) {
          throw encoderError;
        }
        if (encoder.state !== 'configured') {
          throw new Error('Video encoder closed unexpectedly.');
        }

        const timestampUs = frameIndex * frameDurationUs;
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });
        try {
          encoder.encode(frame, { keyFrame: frameIndex % fps === 0 });
          capturedFrames += 1;
        } finally {
          frame.close();
        }

        if (encoderError) {
          throw encoderError;
        }
      },
      async finish(totalDurationSec: number): Promise<MontageRecordingResult> {
        try {
          if (aborted) {
            throw new Error('Recording cancelled.');
          }
          if (encoderError) {
            throw encoderError;
          }
          if (encoder.state === 'configured') {
            await encoder.flush();
            if (encoderError) {
              throw encoderError;
            }
            if ((encoder.state as string) !== 'closed') {
              encoder.close();
            }
          }
          muxer.finalize();
          const blob = new Blob([target.buffer], { type: 'video/mp4' });
          return {
            blob,
            mimeType: 'video/mp4',
            extension: 'mp4',
            width,
            height,
            frameCount: capturedFrames,
            durationSec: totalDurationSec,
            codecLabel: candidate.label,
          };
        } finally {
          encoder.ondequeue = null;
          releaseCanvasBacking(canvas);
        }
      },
      abort() {
        if (aborted) return;
        aborted = true;
        encoder.ondequeue = null;
        try {
          if (encoder.state !== 'closed') {
            encoder.close();
          }
        } catch {
          // ignore
        }
        releaseCanvasBacking(canvas);
      },
    };
  }

  // Fallback to MediaRecorder (MP4 where supported, else WebM)
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
    releaseCanvasBacking(canvas);
    throw new Error('Video recording is not supported in this browser.');
  }

  const chosen = pickMediaRecorderMime();
  const stream = canvas.captureStream(fps);
  const chunks: BlobPart[] = [];
  const pixels = width * height;
  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mimeType,
    videoBitsPerSecond: pixels >= 1_800_000 ? 10_000_000 : pixels >= 900_000 ? 6_500_000 : 4_000_000,
  });

  const stoppedPromise = new Promise<void>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error('MediaRecorder failed while encoding video.'));
    recorder.onstop = () => resolve();
  });

  recorder.start(150);
  let capturedFrames = 0;
  let aborted = false;

  return {
    width,
    height,
    fps,
    usingWebCodecs: false,
    canvas,
    ctx,
    async pushFrame(): Promise<void> {
      if (aborted) {
        throw new Error('Recording cancelled.');
      }
      capturedFrames += 1;
    },
    async finish(totalDurationSec: number): Promise<MontageRecordingResult> {
      try {
        if (aborted) {
          throw new Error('Recording cancelled.');
        }
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        await stoppedPromise;
        const blob = new Blob(chunks, { type: chosen.mimeType });
        chunks.length = 0;
        return {
          blob,
          mimeType: chosen.mimeType,
          extension: chosen.extension,
          width,
          height,
          frameCount: capturedFrames,
          durationSec: totalDurationSec,
          codecLabel: chosen.label,
        };
      } finally {
        for (const track of stream.getTracks()) track.stop();
        releaseCanvasBacking(canvas);
      }
    },
    abort() {
      if (aborted) return;
      aborted = true;
      chunks.length = 0;
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      for (const track of stream.getTracks()) track.stop();
      releaseCanvasBacking(canvas);
    },
  };
}
