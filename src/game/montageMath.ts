export type MontageEasing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'cubicInOut'
  | 'smoothstep';

export const MIN_MONTAGE_DURATION_SEC = 1;
export const MAX_MONTAGE_DURATION_SEC = 30;
export const DEFAULT_MONTAGE_DURATION_SEC = 8;

export const MIN_MONTAGE_DOF = 0;
export const MAX_MONTAGE_DOF = 1;
export const DEFAULT_MONTAGE_DOF = 0;

export interface MontagePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  zoom: number;
  tilt?: number; // roll angle in degrees (-360 .. 360)
  dof?: number; // depth of field strength (0.00 .. 1.00)
  followTarget?: boolean; // when true, x/y/z are anchor-relative offsets sticking to the bike/character
}

export interface MontageKeyframe extends MontagePose {
  id: string;
  /** CapCut-style timeline timestamp in seconds (0 .. totalDurationSec, max 30s). */
  timeSec?: number;
  /** Legacy sequential delta duration (kept optional for backward compatibility). */
  durationSec: number;
  /** Easing curve used when transitioning into this keyframe. */
  easing: MontageEasing;
}

export interface MontageSample extends MontagePose {
  segmentIndex: number;
  timeSec: number;
  totalDurationSec: number;
  finished: boolean;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  targetWidth: number;
  targetHeight: number;
}

export interface PortraitMatteFrame {
  frameWidth: number;
  frameHeight: number;
  barHorizontalPx: number;
  barVerticalPx: number;
}

export type MontagePortraitResolution = '1080x1920' | '720x1280';

export const MONTAGE_PORTRAIT_RESOLUTIONS: Record<
  MontagePortraitResolution,
  { id: MontagePortraitResolution; label: string; width: number; height: number }
> = {
  '1080x1920': { id: '1080x1920', label: '1080×1920', width: 1080, height: 1920 },
  '720x1280': { id: '720x1280', label: '720×1280', width: 720, height: 1280 },
};

export const MONTAGE_EASING_OPTIONS: Array<{ id: MontageEasing; label: string }> = [
  { id: 'easeInOut', label: 'Ease In-Out' },
  { id: 'linear', label: 'Linear' },
  { id: 'easeIn', label: 'Ease In' },
  { id: 'easeOut', label: 'Ease Out' },
  { id: 'cubicInOut', label: 'Cubic Dramatic' },
  { id: 'smoothstep', label: 'Smooth' },
];

export function clampMontageTotalDuration(totalSec: number): number {
  if (!Number.isFinite(totalSec)) return DEFAULT_MONTAGE_DURATION_SEC;
  return Math.max(MIN_MONTAGE_DURATION_SEC, Math.min(MAX_MONTAGE_DURATION_SEC, Number(totalSec)));
}

export function clampMontageDuration(durationSec: number): number {
  if (!Number.isFinite(durationSec)) return 2.0;
  return Math.max(0.25, Math.min(MAX_MONTAGE_DURATION_SEC, Number(durationSec)));
}

export function clampMontageTimestamp(timeSec: number, totalDurationSec = MAX_MONTAGE_DURATION_SEC): number {
  const maxT = clampMontageTotalDuration(totalDurationSec);
  if (!Number.isFinite(timeSec)) return 0;
  return Math.max(0, Math.min(maxT, Number(timeSec)));
}

export function clampMontageDof(dof?: number): number {
  if (typeof dof !== 'number' || !Number.isFinite(dof)) return DEFAULT_MONTAGE_DOF;
  const clamped = Math.max(MIN_MONTAGE_DOF, Math.min(MAX_MONTAGE_DOF, dof));
  return Number(clamped.toFixed(2));
}

export function sortMontageKeyframes(keyframes: ReadonlyArray<MontageKeyframe>): MontageKeyframe[] {
  const withTimes = resolveMontageKeyframeTimes(keyframes);
  return withTimes
    .map((entry) => ({
      ...entry.kf,
      timeSec: entry.timeSec,
    }))
    .sort((a, b) => (a.timeSec ?? 0) - (b.timeSec ?? 0));
}

function resolveMontageKeyframeTimes(
  keyframes: ReadonlyArray<MontageKeyframe>
): Array<{ kf: MontageKeyframe; timeSec: number }> {
  const hasExplicitTimes = keyframes.some(
    (k) => typeof k.timeSec === 'number' && Number.isFinite(k.timeSec)
  );
  if (hasExplicitTimes) {
    return keyframes.map((kf, idx) => ({
      kf,
      timeSec:
        typeof kf.timeSec === 'number' && Number.isFinite(kf.timeSec)
          ? Math.max(0, Math.min(MAX_MONTAGE_DURATION_SEC, kf.timeSec))
          : idx === 0
          ? 0
          : clampMontageDuration(kf.durationSec),
    }));
  }
  const out: Array<{ kf: MontageKeyframe; timeSec: number }> = [];
  let accum = 0;
  for (let i = 0; i < keyframes.length; i++) {
    if (i > 0) {
      accum += clampMontageDuration(keyframes[i].durationSec);
    }
    out.push({
      kf: keyframes[i],
      timeSec: Math.min(MAX_MONTAGE_DURATION_SEC, accum),
    });
  }
  return out;
}

export function applyMontageEasing(tRaw: number, easing: MontageEasing): number {
  const t = Math.max(0, Math.min(1, Number.isFinite(tRaw) ? tRaw : 0));
  switch (easing) {
    case 'linear':
      return t;
    case 'easeIn':
      return t * t;
    case 'easeOut':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'cubicInOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'smoothstep':
      return t * t * (3 - 2 * t);
    default:
      return t;
  }
}

export function shortestAngleLerp(a: number, b: number, t: number): number {
  const tau = Math.PI * 2;
  let diff = (b - a) % tau;
  if (diff > Math.PI) diff -= tau;
  if (diff < -Math.PI) diff += tau;
  return a + diff * t;
}

export function getTotalMontageDuration(
  keyframes: ReadonlyArray<MontageKeyframe>,
  explicitTotalSec?: number
): number {
  if (typeof explicitTotalSec === 'number' && Number.isFinite(explicitTotalSec)) {
    return clampMontageTotalDuration(explicitTotalSec);
  }
  if (keyframes.length < 2) return 0;
  const hasExplicitTimes = keyframes.some(
    (k) => typeof k.timeSec === 'number' && Number.isFinite(k.timeSec)
  );
  if (hasExplicitTimes) {
    let maxT = 0;
    for (const k of keyframes) {
      const t = typeof k.timeSec === 'number' && Number.isFinite(k.timeSec) ? k.timeSec : 0;
      if (t > maxT) maxT = t;
    }
    return Math.min(MAX_MONTAGE_DURATION_SEC, Math.max(0.25, maxT));
  }
  let total = 0;
  for (let i = 1; i < keyframes.length; i++) {
    total += clampMontageDuration(keyframes[i].durationSec);
  }
  return Math.min(MAX_MONTAGE_DURATION_SEC, total);
}

export function sampleMontageAtTime(
  keyframes: ReadonlyArray<MontageKeyframe>,
  timeSecRaw: number,
  explicitTotalSec?: number
): MontageSample | null {
  if (keyframes.length === 0) return null;
  const ordered = sortMontageKeyframes(keyframes);
  const totalDurationSec = getTotalMontageDuration(ordered, explicitTotalSec);

  if (ordered.length === 1) {
    const k = ordered[0];
    return {
      x: k.x,
      y: k.y,
      z: k.z,
      yaw: k.yaw,
      pitch: k.pitch,
      zoom: k.zoom,
      tilt: k.tilt ?? 0,
      dof: clampMontageDof(k.dof),
      followTarget: Boolean(k.followTarget),
      segmentIndex: 0,
      timeSec: clampMontageTimestamp(timeSecRaw, totalDurationSec || MAX_MONTAGE_DURATION_SEC),
      totalDurationSec,
      finished: true,
    };
  }

  const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSecRaw));
  const first = ordered[0];
  const firstT = first.timeSec ?? 0;
  if (clampedTime <= firstT) {
    return {
      x: first.x,
      y: first.y,
      z: first.z,
      yaw: first.yaw,
      pitch: first.pitch,
      zoom: first.zoom,
      tilt: first.tilt ?? 0,
      dof: clampMontageDof(first.dof),
      followTarget: Boolean(first.followTarget),
      segmentIndex: 0,
      timeSec: clampedTime,
      totalDurationSec,
      finished: timeSecRaw >= totalDurationSec,
    };
  }

  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const next = ordered[i];
    const t0 = prev.timeSec ?? 0;
    const t1 = next.timeSec ?? t0;
    if (clampedTime <= t1) {
      const span = t1 - t0;
      const localT = span > 1e-5 ? (clampedTime - t0) / span : 1;
      const easedT = applyMontageEasing(localT, next.easing);
      const prevTilt = prev.tilt ?? 0;
      const nextTilt = next.tilt ?? prevTilt;
      const prevDof = clampMontageDof(prev.dof);
      const nextDof = next.dof !== undefined ? clampMontageDof(next.dof) : prevDof;
      const prevFollow = Boolean(prev.followTarget);
      const nextFollow = Boolean(next.followTarget);
      const followTarget =
        prevFollow === nextFollow ? prevFollow : easedT >= 0.5 ? nextFollow : prevFollow;
      return {
        x: prev.x + (next.x - prev.x) * easedT,
        y: prev.y + (next.y - prev.y) * easedT,
        z: prev.z + (next.z - prev.z) * easedT,
        yaw: shortestAngleLerp(prev.yaw, next.yaw, easedT),
        pitch: prev.pitch + (next.pitch - prev.pitch) * easedT,
        zoom: prev.zoom + (next.zoom - prev.zoom) * easedT,
        tilt: prevTilt + (nextTilt - prevTilt) * easedT,
        dof: prevDof + (nextDof - prevDof) * easedT,
        followTarget,
        segmentIndex: i - 1,
        timeSec: clampedTime,
        totalDurationSec,
        finished: timeSecRaw >= totalDurationSec,
      };
    }
  }

  const last = ordered[ordered.length - 1];
  return {
    x: last.x,
    y: last.y,
    z: last.z,
    yaw: last.yaw,
    pitch: last.pitch,
    zoom: last.zoom,
    tilt: last.tilt ?? 0,
    dof: clampMontageDof(last.dof),
    followTarget: Boolean(last.followTarget),
    segmentIndex: ordered.length - 2,
    timeSec: clampedTime,
    totalDurationSec,
    finished: timeSecRaw >= totalDurationSec,
  };
}

export function computePortraitCropRect(
  sourceWidth: number,
  sourceHeight: number,
  portrait: boolean,
  portraitResolution: MontagePortraitResolution = '1080x1920'
): CropRect {
  const w = Math.max(2, Math.round(sourceWidth));
  const h = Math.max(2, Math.round(sourceHeight));
  const targetRatio = portrait ? 9 / 16 : 16 / 9;
  const sourceRatio = w / h;

  let sw = w;
  let sh = h;
  if (sourceRatio > targetRatio) {
    sh = h;
    sw = Math.max(2, Math.round(h * targetRatio));
  } else {
    sw = w;
    sh = Math.max(2, Math.round(w / targetRatio));
  }

  const sx = Math.max(0, Math.round((w - sw) / 2));
  const sy = Math.max(0, Math.round((h - sh) / 2));
  const portraitDims =
    MONTAGE_PORTRAIT_RESOLUTIONS[portraitResolution] ?? MONTAGE_PORTRAIT_RESOLUTIONS['1080x1920'];

  return {
    sx,
    sy,
    sw,
    sh,
    targetWidth: portrait ? portraitDims.width : 1920,
    targetHeight: portrait ? portraitDims.height : 1080,
  };
}

/**
 * Computes safe internal WebGL render dimensions for MP4 export, optionally capping
 * the short edge (e.g. 720px on SoftwareGL/low-memory GPUs) while keeping exact aspect ratio.
 */
export function computeSafeMontageWebglSize(
  targetWidth: number,
  targetHeight: number,
  maxShortEdge: number | null
): { width: number; height: number } {
  const w = Math.max(2, Math.round(targetWidth));
  const h = Math.max(2, Math.round(targetHeight));
  if (!maxShortEdge || maxShortEdge <= 0) {
    return { width: w, height: h };
  }
  const shortEdge = Math.min(w, h);
  if (shortEdge <= maxShortEdge) {
    return { width: w, height: h };
  }
  const scale = maxShortEdge / shortEdge;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return {
    width: even(w * scale),
    height: even(h * scale),
  };
}

/**
 * Computes the vertical FOV (degrees) for a target recording aspect ratio so that
 * objects framed inside the 9:16 portrait matte window match pixel-for-pixel.
 */
export function computeMatchedVerticalFov(
  baseVerticalFovDeg: number,
  viewportAspect: number,
  targetAspect: number
): number {
  const safeBase = Math.max(10, Math.min(120, baseVerticalFovDeg));
  const safeView = Math.max(0.1, viewportAspect);
  const safeTarget = Math.max(0.1, targetAspect);
  if (safeView >= safeTarget) {
    return safeBase;
  }
  const halfTan = Math.tan((safeBase * Math.PI) / 360) * (safeView / safeTarget);
  return Math.max(8, Math.min(125, (2 * Math.atan(halfTan) * 180) / Math.PI));
}

export function computePortraitMatteFrame(
  viewportWidth: number,
  viewportHeight: number
): PortraitMatteFrame {
  const vw = Math.max(1, viewportWidth);
  const vh = Math.max(1, viewportHeight);
  const targetRatio = 9 / 16;
  const viewRatio = vw / vh;

  if (viewRatio > targetRatio) {
    const frameHeight = vh;
    const frameWidth = Math.round(vh * targetRatio);
    return {
      frameWidth,
      frameHeight,
      barHorizontalPx: Math.max(0, Math.round((vw - frameWidth) / 2)),
      barVerticalPx: 0,
    };
  }

  const frameWidth = vw;
  const frameHeight = Math.round(vw / targetRatio);
  return {
    frameWidth,
    frameHeight,
    barHorizontalPx: 0,
    barVerticalPx: Math.max(0, Math.round((vh - frameHeight) / 2)),
  };
}

export const MIN_FREECAM_SPEED = 0.001;
export const MAX_FREECAM_SPEED = 100;
export const DEFAULT_FREECAM_SPEED = 1;
export const FREECAM_SLIDER_STEPS = 1000;

export function clampFreecamSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return DEFAULT_FREECAM_SPEED;
  const clamped = Math.max(MIN_FREECAM_SPEED, Math.min(MAX_FREECAM_SPEED, speed));
  return Number(clamped.toFixed(3));
}

export function freecamSpeedToSlider(speed: number): number {
  const clamped = clampFreecamSpeed(speed);
  const minLog = Math.log10(MIN_FREECAM_SPEED);
  const maxLog = Math.log10(MAX_FREECAM_SPEED);
  const t = (Math.log10(clamped) - minLog) / (maxLog - minLog);
  return Math.round(Math.max(0, Math.min(1, t)) * FREECAM_SLIDER_STEPS);
}

export function sliderToFreecamSpeed(sliderValue: number): number {
  if (!Number.isFinite(sliderValue)) return DEFAULT_FREECAM_SPEED;
  const t = Math.max(0, Math.min(1, sliderValue / FREECAM_SLIDER_STEPS));
  if (t <= 0) return MIN_FREECAM_SPEED;
  if (t >= 1) return MAX_FREECAM_SPEED;
  const minLog = Math.log10(MIN_FREECAM_SPEED);
  const maxLog = Math.log10(MAX_FREECAM_SPEED);
  const raw = Math.pow(10, minLog + t * (maxLog - minLog));
  const decimals = raw < 1 ? 3 : raw < 10 ? 2 : 1;
  return clampFreecamSpeed(Number(raw.toFixed(decimals)));
}

