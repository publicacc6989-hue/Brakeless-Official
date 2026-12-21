import {
  createIdentityTubeTransform,
  CustomFramePrimitive,
  normalizeCustomPrimitives,
  normalizePrimitiveTransform,
  normalizeTubeTransform,
  TubeTransform3D,
} from './customFrames';
import {
  HANDLEBARS,
  HandlebarId,
  MTB_HANDLEBARS,
  MtbHandlebarId,
} from './types';

export const STORAGE_CUSTOM_HANDLEBARS_KEY = 'apex_fixed_custom_handlebars_v1';

export type HandlebarFinishStyle = 'tape' | 'carbon' | 'chrome' | 'frame';

export interface CustomHandlebarDesign {
  id: string;
  name: string;
  description: string;
  baseHandlebarId?: Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'>;
  finishStyle: HandlebarFinishStyle;
  /** Offset & scale applied to the base handlebar assembly around the stem clamp */
  barTransform: TubeTransform3D;
  /** Hand grip targets relative to stem/bar center */
  gripX: number; // 0.08 .. 0.44m half-width
  gripOffsetY: number; // -0.22 .. 0.22m
  gripOffsetZ: number; // -0.36 .. 0.22m
  pitchBias: number; // -0.22 .. 0.30 rad torso lean bias
  /** Additional user-placed 3D handlebar tubes/extensions/grips */
  primitives: CustomFramePrimitive[];
  createdAt: number;
  updatedAt: number;
}

export const HANDLEBAR_FINISH_OPTIONS: Array<{ value: HandlebarFinishStyle; label: string }> = [
  { value: 'tape', label: 'Bar Tape Matte' },
  { value: 'carbon', label: '3K Carbon Weave' },
  { value: 'chrome', label: 'NJS Chrome Alloy' },
  { value: 'frame', label: 'Match Frame Paint' },
];

function clampNum(v: unknown, fb: number, min: number, max: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
}

export function isValidBaseHandlebarId(
  id: unknown
): id is Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'> {
  if (typeof id !== 'string' || id === 'custom') return false;
  return HANDLEBARS.some((h) => h.id === id) || MTB_HANDLEBARS.some((h) => h.id === id);
}

export function createDefaultCustomHandlebar(
  name = 'Custom Cockpit Bar',
  nowMs = Date.now()
): CustomHandlebarDesign {
  return {
    id: `custom-bar-${nowMs}`,
    name: name.trim() || 'Custom Cockpit Bar',
    description: '3D sculpted custom handlebar with adjustable reach, flare & hand grips.',
    baseHandlebarId: 'dropbar-2-velobike-skat',
    finishStyle: 'carbon',
    barTransform: createIdentityTubeTransform(),
    gripX: 0.168,
    gripOffsetY: -0.092,
    gripOffsetZ: -0.082,
    pitchBias: 0.14,
    primitives: [],
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export function duplicateStockHandlebar(
  baseId: Exclude<HandlebarId, 'custom'> | Exclude<MtbHandlebarId, 'custom'>,
  customName?: string,
  nowMs = Date.now()
): CustomHandlebarDesign {
  const fixieMeta = HANDLEBARS.find((h) => h.id === baseId);
  const mtbMeta = MTB_HANDLEBARS.find((h) => h.id === baseId);

  let gripX = 0.2;
  let gripOffsetY = 0;
  let gripOffsetZ = -0.1;
  let pitchBias = 0.05;
  let finishStyle: HandlebarFinishStyle = 'tape';

  if (fixieMeta) {
    gripX = fixieMeta.gripX;
    gripOffsetY = fixieMeta.gripOffsetY;
    gripOffsetZ = fixieMeta.gripOffsetZ;
    pitchBias = fixieMeta.pitchBias;
    if (baseId === 'dropbar-1') finishStyle = 'tape';
    else finishStyle = 'carbon';
  } else if (mtbMeta) {
    gripX = baseId === 'mtb-riser-high' ? 0.365 : baseId === 'mtb-sweepback' ? 0.345 : 0.355;
    gripOffsetY = baseId === 'mtb-riser-high' ? 0.045 : baseId === 'mtb-riser-low' ? 0.025 : 0.005;
    gripOffsetZ = baseId === 'mtb-sweepback' ? 0.032 : 0.008;
    pitchBias = 0;
    finishStyle = baseId === 'mtb-integrated-cockpit' || baseId === 'mtb-flat-straight' ? 'carbon' : 'tape';
  }

  const label = (customName ?? `${(fixieMeta ?? mtbMeta)?.name ?? baseId} Lab`).trim().slice(0, 32);
  return {
    id: `custom-bar-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    name: label || 'Duplicated Bar',
    description: `Duplicated from ${(fixieMeta ?? mtbMeta)?.name ?? baseId}.`,
    baseHandlebarId: baseId,
    finishStyle,
    barTransform: createIdentityTubeTransform(),
    gripX,
    gripOffsetY,
    gripOffsetZ,
    pitchBias,
    primitives: [],
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export function duplicateCustomHandlebarDesign(
  source: CustomHandlebarDesign,
  nowMs = Date.now()
): CustomHandlebarDesign {
  return {
    ...source,
    id: `custom-bar-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    name: `${source.name.slice(0, 26)} Copy`,
    barTransform: normalizeTubeTransform(source.barTransform),
    primitives: source.primitives.map((p, idx) => ({
      ...p,
      id: `bar-prim-${nowMs}-${idx}-${Math.floor(Math.random() * 1000)}`,
      transform: normalizePrimitiveTransform(p.transform),
    })),
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export function normalizeCustomHandlebars(raw: unknown): CustomHandlebarDesign[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const validFinishes = new Set<HandlebarFinishStyle>(['tape', 'carbon', 'chrome', 'frame']);
  const out: CustomHandlebarDesign[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<CustomHandlebarDesign> | null;
    if (!item || typeof item !== 'object') continue;

    const baseId =
      typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `custom-bar-${i + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) id = `${baseId}-${suffix++}`;
    seen.add(id);

    const finishStyle: HandlebarFinishStyle = validFinishes.has(item.finishStyle as HandlebarFinishStyle)
      ? (item.finishStyle as HandlebarFinishStyle)
      : 'carbon';

    out.push({
      id,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim().slice(0, 32)
          : `Custom Bar ${i + 1}`,
      description:
        typeof item.description === 'string' && item.description.trim()
          ? item.description.trim().slice(0, 100)
          : 'Custom 3D cockpit handlebar.',
      baseHandlebarId: isValidBaseHandlebarId(item.baseHandlebarId)
        ? item.baseHandlebarId
        : 'dropbar-2-velobike-skat',
      finishStyle,
      barTransform: normalizeTubeTransform(item.barTransform),
      gripX: clampNum(item.gripX, 0.2, 0.08, 0.44),
      gripOffsetY: clampNum(item.gripOffsetY, 0, -0.22, 0.22),
      gripOffsetZ: clampNum(item.gripOffsetZ, -0.1, -0.36, 0.22),
      pitchBias: clampNum(item.pitchBias, 0.06, -0.22, 0.3),
      primitives: normalizeCustomPrimitives(item.primitives),
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
    });
  }
  return out;
}

export function loadCustomHandlebars(): CustomHandlebarDesign[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOM_HANDLEBARS_KEY);
    if (!raw) return [];
    return normalizeCustomHandlebars(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomHandlebars(bars: CustomHandlebarDesign[]): CustomHandlebarDesign[] {
  const normalized = normalizeCustomHandlebars(bars);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_CUSTOM_HANDLEBARS_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors
    }
  }
  return normalized;
}

export function upsertCustomHandlebar(
  bars: CustomHandlebarDesign[],
  draft: CustomHandlebarDesign,
  nowMs = Date.now()
): { bars: CustomHandlebarDesign[]; saved: CustomHandlebarDesign } {
  const clean: CustomHandlebarDesign = {
    ...draft,
    name: draft.name.trim().slice(0, 32) || 'Custom Bar',
    baseHandlebarId: isValidBaseHandlebarId(draft.baseHandlebarId)
      ? draft.baseHandlebarId
      : 'dropbar-2-velobike-skat',
    barTransform: normalizeTubeTransform(draft.barTransform),
    gripX: clampNum(draft.gripX, 0.2, 0.08, 0.44),
    gripOffsetY: clampNum(draft.gripOffsetY, 0, -0.22, 0.22),
    gripOffsetZ: clampNum(draft.gripOffsetZ, -0.1, -0.36, 0.22),
    pitchBias: clampNum(draft.pitchBias, 0.06, -0.22, 0.3),
    primitives: normalizeCustomPrimitives(draft.primitives),
    updatedAt: nowMs,
  };
  const exists = bars.some((b) => b.id === clean.id);
  const next = exists ? bars.map((b) => (b.id === clean.id ? clean : b)) : [clean, ...bars];
  return { bars: saveCustomHandlebars(next), saved: clean };
}

export function deleteCustomHandlebar(
  bars: CustomHandlebarDesign[],
  id: string
): CustomHandlebarDesign[] {
  return saveCustomHandlebars(bars.filter((b) => b.id !== id));
}
