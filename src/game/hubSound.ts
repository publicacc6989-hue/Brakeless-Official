import type { MtbHubConfig } from './types.ts';
import { SPEED_CALIBRATION_RATIO } from './environmentMath.ts';

export const MAX_CUSTOM_HUB_DURATION_SEC = 10;
export const MIN_HUB_REF_SPEED_KMH = 15;
export const MAX_HUB_REF_SPEED_KMH = 45;
export const DEFAULT_HUB_REF_SPEED_KMH = 25;
export const MIN_HUB_GAIN = 0.2;
export const MAX_HUB_GAIN = 2.0;
export const DEFAULT_HUB_GAIN = 1.0;

export const DEFAULT_MTB_HUB_SETTINGS: MtbHubConfig = {
  mode: 'stock',
  customSoundId: null,
  customSoundName: '',
  durationSec: 0,
  gain: DEFAULT_HUB_GAIN,
  referenceSpeedKmh: DEFAULT_HUB_REF_SPEED_KMH,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function clampCustomHubDurationSec(sec: unknown): number {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_CUSTOM_HUB_DURATION_SEC, Math.round(n * 100) / 100);
}

export function clampCustomHubWindow(
  totalDurationSec: number,
  requestedStartSec: number
): { startSec: number; durationSec: number } {
  const total = Number.isFinite(totalDurationSec) && totalDurationSec > 0 ? totalDurationSec : 0;
  if (total <= 0) {
    return { startSec: 0, durationSec: 0 };
  }
  if (total <= MAX_CUSTOM_HUB_DURATION_SEC) {
    return { startSec: 0, durationSec: Math.round(total * 100) / 100 };
  }
  const maxStart = Math.max(0, total - MAX_CUSTOM_HUB_DURATION_SEC);
  const startSec = clamp(Number.isFinite(requestedStartSec) ? requestedStartSec : 0, 0, maxStart);
  return {
    startSec: Math.round(startSec * 100) / 100,
    durationSec: MAX_CUSTOM_HUB_DURATION_SEC,
  };
}

export function normalizeMtbHubConfig(raw?: Partial<MtbHubConfig> | null): MtbHubConfig {
  const customSoundId =
    typeof raw?.customSoundId === 'string' && raw.customSoundId.trim().length > 0
      ? raw.customSoundId.trim()
      : null;
  const customSoundName =
    typeof raw?.customSoundName === 'string' ? raw.customSoundName.trim().slice(0, 64) : '';
  const durationSec = clampCustomHubDurationSec(raw?.durationSec);
  const rawGain = Number(raw?.gain);
  const gain = Number.isFinite(rawGain)
    ? Math.round(clamp(rawGain, MIN_HUB_GAIN, MAX_HUB_GAIN) * 100) / 100
    : DEFAULT_HUB_GAIN;
  const rawRef = Number(raw?.referenceSpeedKmh);
  const referenceSpeedKmh = Number.isFinite(rawRef)
    ? Math.round(clamp(rawRef, MIN_HUB_REF_SPEED_KMH, MAX_HUB_REF_SPEED_KMH))
    : DEFAULT_HUB_REF_SPEED_KMH;
  const mode = raw?.mode === 'custom' && customSoundId !== null ? 'custom' : 'stock';

  return {
    mode,
    customSoundId,
    customSoundName,
    durationSec,
    gain,
    referenceSpeedKmh,
  };
}

export function areMtbHubConfigsEqual(a: MtbHubConfig, b: MtbHubConfig): boolean {
  const na = normalizeMtbHubConfig(a);
  const nb = normalizeMtbHubConfig(b);
  return (
    na.mode === nb.mode &&
    na.customSoundId === nb.customSoundId &&
    na.customSoundName === nb.customSoundName &&
    Math.abs(na.durationSec - nb.durationSec) < 0.02 &&
    Math.abs(na.gain - nb.gain) < 0.02 &&
    na.referenceSpeedKmh === nb.referenceSpeedKmh
  );
}

export interface CustomHubDynamicParams {
  active: boolean;
  speedKmh: number;
  playbackRate: number;
  lowpassHz: number;
  volume: number;
}

/**
 * Computes real-time speed-reactive DSP parameters for custom MTB freehub sounds
 * when coasting (non-pedaling):
 * - Fast non-pedaling speed increases playbackRate (higher pawl engagement frequency),
 *   opens the low-pass filter to let crisp high-end transients through, and boosts presence.
 * - Slowing down smoothly drops pitch/rate, rolls off high frequencies (950 Hz -> 16.5 kHz),
 *   and decays amplitude to silence as speed nears zero.
 * - Pedaling or riding Fixie immediately mutes the freehub.
 */
export function computeCustomHubDynamicParams(input: {
  isMtb: boolean;
  isPedaling: boolean;
  speedMps: number;
  gain?: number;
  referenceSpeedKmh?: number;
}): CustomHubDynamicParams {
  const speedKmh = Math.abs(input.speedMps) * 3.6 * SPEED_CALIBRATION_RATIO;
  if (!input.isMtb || input.isPedaling || !Number.isFinite(speedKmh) || speedKmh <= 0.7) {
    return {
      active: false,
      speedKmh: Number.isFinite(speedKmh) ? speedKmh : 0,
      playbackRate: 0.42,
      lowpassHz: 950,
      volume: 0,
    };
  }

  const refSpeedKmh = clamp(
    Number.isFinite(input.referenceSpeedKmh) ? Number(input.referenceSpeedKmh) : DEFAULT_HUB_REF_SPEED_KMH,
    MIN_HUB_REF_SPEED_KMH,
    MAX_HUB_REF_SPEED_KMH
  );
  const userGain = clamp(
    Number.isFinite(input.gain) ? Number(input.gain) : DEFAULT_HUB_GAIN,
    MIN_HUB_GAIN,
    MAX_HUB_GAIN
  );

  const ratio = speedKmh / refSpeedKmh;
  // Playback rate: smooth slowdown drop below 1.0 down to 0.42x, fast coasting rise up to 1.95x
  const playbackRate =
    ratio <= 1
      ? 0.42 + 0.58 * Math.pow(clamp(ratio, 0, 1), 0.85)
      : 1.0 + Math.min(0.95, (ratio - 1) * 0.52);

  // Progressive slowdown fall-off (0..1 as speed climbs from 0.7 km/h to 18 km/h)
  const lowSpeed01 = clamp((speedKmh - 0.7) / 17.3, 0, 1);
  const falloff01 = Math.pow(lowSpeed01, 0.75);
  // Fast non-pedaling speed boost (extra energy above reference speed)
  const highSpeed01 = clamp((speedKmh - refSpeedKmh) / 38, 0, 1);

  // Low-pass filter sweep: muffled 950 Hz when creeping to stop -> open 16.5 kHz at high coasting speed
  const lowpassHz = Math.round(950 + falloff01 * 5200 + highSpeed01 * 10350);

  // Amplitude fall-off + high-speed presence
  const rawVolume = userGain * (0.04 + 0.44 * falloff01 + 0.26 * highSpeed01);
  const volume = clamp(rawVolume, 0, 0.92);

  return {
    active: true,
    speedKmh,
    playbackRate: Math.round(playbackRate * 1000) / 1000,
    lowpassHz,
    volume: Math.round(volume * 1000) / 1000,
  };
}

export function createCustomHubId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `hub-${Date.now()}-${rand}`;
}

/**
 * Encodes up to MAX_CUSTOM_HUB_DURATION_SEC (10s) of an AudioBuffer starting at `startSec`
 * into a 16-bit PCM WAV Blob for compact, reliable offline persistence and fast decoding.
 */
export function encodeAudioBufferSliceToWav(
  buffer: AudioBuffer,
  requestedStartSec = 0,
  maxDurationSec = MAX_CUSTOM_HUB_DURATION_SEC
): { blob: Blob; durationSec: number } {
  const cappedLimit = Math.min(MAX_CUSTOM_HUB_DURATION_SEC, Math.max(0.1, maxDurationSec));
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  const startSample = Math.max(
    0,
    Math.min(totalSamples - 1, Math.floor(Math.max(0, requestedStartSec) * sampleRate))
  );
  const maxSliceSamples = Math.floor(cappedLimit * sampleRate);
  const sliceSamples = Math.max(1, Math.min(totalSamples - startSample, maxSliceSamples));
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const bytesPerSample = 2;
  const dataByteLength = sliceSamples * numChannels * bytesPerSample;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  let writeOffset = 44;
  // Gentle 6ms edge fade-in / fade-out so seamless loop transitions don't click
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.006), Math.floor(sliceSamples / 4));
  for (let i = 0; i < sliceSamples; i++) {
    let env = 1;
    if (fadeSamples > 0) {
      if (i < fadeSamples) {
        env = i / fadeSamples;
      } else if (i >= sliceSamples - fadeSamples) {
        env = Math.max(0, (sliceSamples - 1 - i) / fadeSamples);
      }
    }
    const sampleIdx = startSample + i;
    for (let ch = 0; ch < numChannels; ch++) {
      const s = clamp(channelData[ch][sampleIdx] * env, -1, 1);
      view.setInt16(writeOffset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      writeOffset += 2;
    }
  }

  const durationSec = Math.min(
    MAX_CUSTOM_HUB_DURATION_SEC,
    Math.round((sliceSamples / sampleRate) * 100) / 100
  );
  return {
    blob: new Blob([wavBuffer], { type: 'audio/wav' }),
    durationSec,
  };
}

const HUB_DB_NAME = 'brakeless_custom_hubs_v1';
const HUB_STORE_NAME = 'hubAudio';
const memoryHubCache = new Map<string, Blob>();

function openHubDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(HUB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HUB_STORE_NAME)) {
          db.createObjectStore(HUB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCustomHubAudioBlob(id: string, blob: Blob): Promise<void> {
  memoryHubCache.set(id, blob);
  const db = await openHubDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HUB_STORE_NAME, 'readwrite');
      tx.objectStore(HUB_STORE_NAME).put(blob, id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

export async function loadCustomHubAudioBlob(id: string): Promise<Blob | null> {
  const cached = memoryHubCache.get(id);
  if (cached) return cached;
  const db = await openHubDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HUB_STORE_NAME, 'readonly');
      const req = tx.objectStore(HUB_STORE_NAME).get(id);
      req.onsuccess = () => {
        const res = req.result;
        db.close();
        if (res instanceof Blob) {
          memoryHubCache.set(id, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function deleteCustomHubAudioBlob(id: string): Promise<void> {
  memoryHubCache.delete(id);
  const db = await openHubDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HUB_STORE_NAME, 'readwrite');
      tx.objectStore(HUB_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      resolve();
    }
  });
}
