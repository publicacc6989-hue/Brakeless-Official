export type HudButtonId =
  | 'steerLeft'
  | 'steerRight'
  | 'wheelie'
  | 'hop'
  | 'backpedal'
  | 'skid'
  | 'pedal'
  | 'sprint'
  | 'shiftDown'
  | 'shiftUp'
  | 'aero';

export interface HudButtonPlacement {
  /** Horizontal center position as percentage of viewport width (0..100). */
  xPct: number;
  /** Vertical center position as percentage of viewport height (0..100). */
  yPct: number;
  /** Uniform scale multiplier (0.65..1.5). */
  scale: number;
  /** Opacity multiplier (0.35..1.0). */
  opacity: number;
}

export type CustomHudLayout = Record<HudButtonId, HudButtonPlacement>;

export interface HudButtonMeta {
  id: HudButtonId;
  label: string;
  shortLabel: string;
  group: 'steer' | 'action' | 'mtb';
}

export const HUD_BUTTON_IDS: readonly HudButtonId[] = [
  'steerLeft',
  'steerRight',
  'wheelie',
  'hop',
  'backpedal',
  'skid',
  'pedal',
  'sprint',
  'shiftDown',
  'shiftUp',
  'aero',
];

export const HUD_BUTTON_META: Record<HudButtonId, HudButtonMeta> = {
  steerLeft: { id: 'steerLeft', label: 'Steer Left', shortLabel: '◀', group: 'steer' },
  steerRight: { id: 'steerRight', label: 'Steer Right', shortLabel: '▶', group: 'steer' },
  wheelie: { id: 'wheelie', label: 'Wheelie', shortLabel: 'WHEELIE', group: 'action' },
  hop: { id: 'hop', label: 'Hop', shortLabel: 'HOP', group: 'action' },
  backpedal: { id: 'backpedal', label: 'Backpedal', shortLabel: 'BACKPEDAL', group: 'action' },
  skid: { id: 'skid', label: 'Skid / Brake', shortLabel: 'SKID', group: 'action' },
  pedal: { id: 'pedal', label: 'Pedal', shortLabel: 'PEDAL', group: 'action' },
  sprint: { id: 'sprint', label: 'Sprint', shortLabel: 'SPRINT', group: 'action' },
  shiftDown: { id: 'shiftDown', label: 'Shift Down (MTB)', shortLabel: 'SHIFT -', group: 'mtb' },
  shiftUp: { id: 'shiftUp', label: 'Shift Up (MTB)', shortLabel: 'SHIFT +', group: 'mtb' },
  aero: { id: 'aero', label: 'Aero Mode (Race)', shortLabel: 'AERO', group: 'mtb' },
};

export const HUD_LAYOUT_STORAGE_KEY = 'brakeless_hud_layout_v1';

export const DEFAULT_HUD_LAYOUT: CustomHudLayout = {
  steerLeft: { xPct: 8, yPct: 87, scale: 1, opacity: 1 },
  steerRight: { xPct: 18, yPct: 87, scale: 1, opacity: 1 },
  wheelie: { xPct: 68, yPct: 72, scale: 1, opacity: 1 },
  hop: { xPct: 80, yPct: 72, scale: 1, opacity: 1 },
  shiftDown: { xPct: 76, yPct: 60, scale: 1, opacity: 1 },
  shiftUp: { xPct: 89, yPct: 60, scale: 1, opacity: 1 },
  aero: { xPct: 63, yPct: 60, scale: 1, opacity: 1 },
  backpedal: { xPct: 60, yPct: 87, scale: 1, opacity: 1 },
  skid: { xPct: 72, yPct: 87, scale: 1, opacity: 1 },
  pedal: { xPct: 82, yPct: 87, scale: 1, opacity: 1 },
  sprint: { xPct: 92, yPct: 87, scale: 1, opacity: 1 },
};

export const HUD_MIN_PCT = 4;
export const HUD_MAX_PCT = 96;
export const HUD_MIN_SCALE = 0.65;
export const HUD_MAX_SCALE = 1.5;
export const HUD_MIN_OPACITY = 0.35;
export const HUD_MAX_OPACITY = 1.0;

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function cloneHudLayout(layout: CustomHudLayout): CustomHudLayout {
  const out = {} as CustomHudLayout;
  for (const id of HUD_BUTTON_IDS) {
    const p = layout[id] ?? DEFAULT_HUD_LAYOUT[id];
    out[id] = { xPct: p.xPct, yPct: p.yPct, scale: p.scale, opacity: p.opacity };
  }
  return out;
}

export function normalizeHudButtonPlacement(
  raw: Partial<HudButtonPlacement> | null | undefined,
  fallback: HudButtonPlacement
): HudButtonPlacement {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  return {
    xPct: Number(clampFinite(raw.xPct, HUD_MIN_PCT, HUD_MAX_PCT, fallback.xPct).toFixed(2)),
    yPct: Number(clampFinite(raw.yPct, HUD_MIN_PCT, HUD_MAX_PCT, fallback.yPct).toFixed(2)),
    scale: Number(clampFinite(raw.scale, HUD_MIN_SCALE, HUD_MAX_SCALE, fallback.scale).toFixed(2)),
    opacity: Number(
      clampFinite(raw.opacity, HUD_MIN_OPACITY, HUD_MAX_OPACITY, fallback.opacity).toFixed(2)
    ),
  };
}

export function normalizeHudLayout(raw: unknown): CustomHudLayout {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const out = {} as CustomHudLayout;
  for (const id of HUD_BUTTON_IDS) {
    const fallback = DEFAULT_HUD_LAYOUT[id];
    const item = rec ? (rec[id] as Partial<HudButtonPlacement> | undefined) : undefined;
    out[id] = normalizeHudButtonPlacement(item, fallback);
  }
  return out;
}

export function isHudLayoutModified(layout: CustomHudLayout | null | undefined): boolean {
  if (!layout) return false;
  for (const id of HUD_BUTTON_IDS) {
    const cur = layout[id];
    const def = DEFAULT_HUD_LAYOUT[id];
    if (!cur) continue;
    if (
      Math.abs(cur.xPct - def.xPct) > 0.1 ||
      Math.abs(cur.yPct - def.yPct) > 0.1 ||
      Math.abs(cur.scale - def.scale) > 0.01 ||
      Math.abs(cur.opacity - def.opacity) > 0.01
    ) {
      return true;
    }
  }
  return false;
}

export function loadHudLayoutFromStorage(): CustomHudLayout | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const norm = normalizeHudLayout(parsed);
    return isHudLayoutModified(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function saveHudLayoutToStorage(layout: CustomHudLayout | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!layout || !isHudLayoutModified(layout)) {
      window.localStorage.removeItem(HUD_LAYOUT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(normalizeHudLayout(layout)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getHudButtonInlineStyle(
  placement: HudButtonPlacement
): { left: string; top: string; transform: string; opacity: number } {
  return {
    left: `${placement.xPct}%`,
    top: `${placement.yPct}%`,
    transform: `translate(-50%, -50%) scale(${placement.scale})`,
    opacity: placement.opacity,
  };
}
