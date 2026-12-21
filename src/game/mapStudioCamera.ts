export interface MapStudioCameraSettings {
  /** Base WASD / Q-E fly movement speed in world units per second (5..200). */
  moveSpeed: number;
  /** Scroll wheel forward/backward dolly speed multiplier (0.2..8.0). */
  scrollSpeed: number;
}

export const MAP_STUDIO_CAM_STORAGE_KEY = 'brakeless_map_studio_cam_v1';

export const MIN_MAP_STUDIO_MOVE_SPEED = 5;
export const MAX_MAP_STUDIO_MOVE_SPEED = 200;
export const DEFAULT_MAP_STUDIO_MOVE_SPEED = 36;

export const MIN_MAP_STUDIO_SCROLL_SPEED = 0.2;
export const MAX_MAP_STUDIO_SCROLL_SPEED = 8.0;
export const DEFAULT_MAP_STUDIO_SCROLL_SPEED = 1.6;

export const DEFAULT_MAP_STUDIO_CAMERA_SETTINGS: MapStudioCameraSettings = {
  moveSpeed: DEFAULT_MAP_STUDIO_MOVE_SPEED,
  scrollSpeed: DEFAULT_MAP_STUDIO_SCROLL_SPEED,
};

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeMapStudioCameraSettings(
  raw?: Partial<MapStudioCameraSettings> | null
): MapStudioCameraSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MAP_STUDIO_CAMERA_SETTINGS };
  }
  return {
    moveSpeed: Number(
      clampFinite(
        raw.moveSpeed,
        MIN_MAP_STUDIO_MOVE_SPEED,
        MAX_MAP_STUDIO_MOVE_SPEED,
        DEFAULT_MAP_STUDIO_MOVE_SPEED
      ).toFixed(1)
    ),
    scrollSpeed: Number(
      clampFinite(
        raw.scrollSpeed,
        MIN_MAP_STUDIO_SCROLL_SPEED,
        MAX_MAP_STUDIO_SCROLL_SPEED,
        DEFAULT_MAP_STUDIO_SCROLL_SPEED
      ).toFixed(2)
    ),
  };
}

export function loadMapStudioCameraSettings(): MapStudioCameraSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_MAP_STUDIO_CAMERA_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(MAP_STUDIO_CAM_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MAP_STUDIO_CAMERA_SETTINGS };
    return normalizeMapStudioCameraSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MAP_STUDIO_CAMERA_SETTINGS };
  }
}

export function saveMapStudioCameraSettings(settings: MapStudioCameraSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      MAP_STUDIO_CAM_STORAGE_KEY,
      JSON.stringify(normalizeMapStudioCameraSettings(settings))
    );
  } catch {
    // Ignore storage errors
  }
}

export interface MapStudioFlyDeltaInput {
  forward: number; // +1 for W, -1 for S
  strafe: number; // +1 for D, -1 for A
  vertical: number; // +1 for E, -1 for Q
  lookDir: [number, number, number];
  moveSpeed: number;
  boost: boolean;
  dt: number;
}

/**
 * Computes world-space translation delta for Map Studio PC fly navigation (WASD + Q/E).
 * W/S move horizontally along camera XZ look direction, A/D strafe perpendicular, Q/E move -Y/+Y.
 */
export function computeMapStudioFlyDelta(input: MapStudioFlyDeltaInput): [number, number, number] {
  const { forward, strafe, vertical, lookDir, moveSpeed, boost, dt } = input;
  if (dt <= 0 || (forward === 0 && strafe === 0 && vertical === 0)) {
    return [0, 0, 0];
  }
  let fx = lookDir[0];
  let fz = lookDir[2];
  const fLen = Math.hypot(fx, fz);
  if (fLen > 1e-5) {
    fx /= fLen;
    fz /= fLen;
  } else {
    fx = 0;
    fz = -1;
  }
  // Right vector = normalize(cross(forwardXZ, up(0,1,0))) = (-fz, 0, fx)
  const rx = -fz;
  const rz = fx;

  let dx = fx * forward + rx * strafe;
  let dz = fz * forward + rz * strafe;
  const hLen = Math.hypot(dx, dz);
  if (hLen > 1) {
    dx /= hLen;
    dz /= hLen;
  }
  const dy = Math.max(-1, Math.min(1, vertical));
  const speed = clampFinite(
    moveSpeed,
    MIN_MAP_STUDIO_MOVE_SPEED,
    MAX_MAP_STUDIO_MOVE_SPEED,
    DEFAULT_MAP_STUDIO_MOVE_SPEED
  );
  const mult = boost ? 2.2 : 1.0;
  const step = speed * mult * dt;
  return [dx * step, dy * step, dz * step];
}

/**
 * Computes world-space translation delta along full 3D camera look direction for mouse wheel fly-through.
 * Negative deltaY (scroll up/away) flies forward; positive deltaY (scroll down) flies backward.
 */
export function computeMapStudioScrollDelta(
  wheelDeltaY: number,
  lookDir: [number, number, number],
  scrollSpeed: number
): [number, number, number] {
  if (!Number.isFinite(wheelDeltaY) || wheelDeltaY === 0) return [0, 0, 0];
  const dirLen = Math.hypot(lookDir[0], lookDir[1], lookDir[2]) || 1;
  const nx = lookDir[0] / dirLen;
  const ny = lookDir[1] / dirLen;
  const nz = lookDir[2] / dirLen;
  const safeSpeed = clampFinite(
    scrollSpeed,
    MIN_MAP_STUDIO_SCROLL_SPEED,
    MAX_MAP_STUDIO_SCROLL_SPEED,
    DEFAULT_MAP_STUDIO_SCROLL_SPEED
  );
  // Clamp huge trackpad bursts while keeping crisp PC mouse-wheel response
  const clampedWheel = Math.max(-240, Math.min(240, wheelDeltaY));
  const dist = (-clampedWheel / 100) * 8.5 * safeSpeed;
  return [nx * dist, ny * dist, nz * dist];
}
