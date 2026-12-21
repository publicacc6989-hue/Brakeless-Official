import { FRAMESETS, FramesetId } from './types';

export const STORAGE_CUSTOM_FRAMES_KEY = 'apex_fixed_custom_frames_v1';

export type FrameTubeKey =
  | 'topTube'
  | 'downTube'
  | 'seatTube'
  | 'headTube'
  | 'seatStays'
  | 'chainStays'
  | 'fork';

export type PrimitiveShape = 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus' | 'capsule';
export type PrimitiveParentPart = 'frame' | 'frontWheel' | 'rearWheel';
export type PrimitiveMaterialStyle = 'frame' | 'carbon' | 'chrome' | 'accent' | 'custom';

export interface TubeTransform3D {
  pos: [number, number, number]; // meters offset X, Y, Z
  scale: [number, number, number]; // scale factor X, Y, Z (around 1.0)
  rot: [number, number, number]; // Euler degrees X, Y, Z
}

export interface CustomFramePrimitive {
  id: string;
  name: string;
  shape: PrimitiveShape;
  parentPart: PrimitiveParentPart;
  transform: TubeTransform3D;
  color: string;
  materialStyle: PrimitiveMaterialStyle;
}

export interface CustomFrameDesign {
  id: string;
  name: string;
  description: string;
  baseFramesetId?: Exclude<FramesetId, 'custom'>;
  createdAt: number;
  updatedAt: number;
  chassisTransform: TubeTransform3D;
  tubes: Record<FrameTubeKey, TubeTransform3D>;
  primitives: CustomFramePrimitive[];
}

export const FRAME_TUBE_LABELS: Array<{ key: FrameTubeKey; label: string }> = [
  { key: 'topTube', label: 'Top Tube' },
  { key: 'downTube', label: 'Down Tube' },
  { key: 'seatTube', label: 'Seat Tube' },
  { key: 'headTube', label: 'Head Tube' },
  { key: 'seatStays', label: 'Seat Stays' },
  { key: 'chainStays', label: 'Chain Stays' },
  { key: 'fork', label: 'Front Fork' },
];

export const PRIMITIVE_SHAPE_OPTIONS: Array<{ shape: PrimitiveShape; label: string; short: string }> = [
  { shape: 'box', label: 'Cube', short: 'Cube' },
  { shape: 'cylinder', label: 'Cylinder', short: 'Cyl' },
  { shape: 'sphere', label: 'Sphere', short: 'Sph' },
  { shape: 'cone', label: 'Cone', short: 'Cone' },
  { shape: 'torus', label: 'Torus Ring', short: 'Torus' },
  { shape: 'capsule', label: 'Capsule', short: 'Caps' },
];

export const PRIMITIVE_PARENT_OPTIONS: Array<{ value: PrimitiveParentPart; label: string; badge: string }> = [
  { value: 'frame', label: 'Frame Assembly', badge: 'FRAME' },
  { value: 'frontWheel', label: 'Front Wheel', badge: 'F.WHL' },
  { value: 'rearWheel', label: 'Rear Wheel', badge: 'R.WHL' },
];

export const PRIMITIVE_MATERIAL_OPTIONS: Array<{ value: PrimitiveMaterialStyle; label: string }> = [
  { value: 'frame', label: 'Frame Paint' },
  { value: 'carbon', label: '3K Carbon' },
  { value: 'chrome', label: 'Chrome Alloy' },
  { value: 'accent', label: 'Accent Trim' },
  { value: 'custom', label: 'Custom Color' },
];

export const PRIMITIVE_COLOR_SWATCHES: string[] = [
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f8fafc',
  '#18181b',
];

export function createIdentityTubeTransform(): TubeTransform3D {
  return {
    pos: [0, 0, 0],
    scale: [1, 1, 1],
    rot: [0, 0, 0],
  };
}

function clampTuple3(
  raw: unknown,
  fallback: [number, number, number],
  min: number,
  max: number
): [number, number, number] {
  if (!Array.isArray(raw) || raw.length < 3) return [...fallback] as [number, number, number];
  const x = Number(raw[0]);
  const y = Number(raw[1]);
  const z = Number(raw[2]);
  return [
    Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fallback[0],
    Number.isFinite(y) ? Math.max(min, Math.min(max, y)) : fallback[1],
    Number.isFinite(z) ? Math.max(min, Math.min(max, z)) : fallback[2],
  ];
}

export function normalizeTubeTransform(raw?: Partial<TubeTransform3D> | null): TubeTransform3D {
  const input = raw ?? {};
  return {
    pos: clampTuple3(input.pos, [0, 0, 0], -0.45, 0.45),
    scale: clampTuple3(input.scale, [1, 1, 1], 0.25, 2.5),
    rot: clampTuple3(input.rot, [0, 0, 0], -90, 90),
  };
}

export function normalizePrimitiveTransform(raw?: Partial<TubeTransform3D> | null): TubeTransform3D {
  const input = raw ?? {};
  return {
    pos: clampTuple3(input.pos, [0, 0, 0], -1.25, 1.25),
    scale: clampTuple3(input.scale, [1, 1, 1], 0.08, 6.0),
    rot: clampTuple3(input.rot, [0, 0, 0], -180, 180),
  };
}

export function getDefaultPrimitivePos(
  shape: PrimitiveShape,
  parentPart: PrimitiveParentPart,
  indexOffset = 0
): [number, number, number] {
  const stagger = (indexOffset % 5) * 0.035;
  if (parentPart === 'frontWheel' || parentPart === 'rearWheel') {
    if (shape === 'torus') return [0, 0, 0];
    return [0.025, 0.04 + stagger * 0.4, 0];
  }
  // Center of bike main triangle above bottom bracket
  return [0, 0.7 + stagger * 0.5, -0.02 - stagger * 0.5];
}

export function createCustomPrimitive(
  shape: PrimitiveShape,
  parentPart: PrimitiveParentPart = 'frame',
  existingCount = 0,
  nowMs = Date.now()
): CustomFramePrimitive {
  const label = PRIMITIVE_SHAPE_OPTIONS.find((s) => s.shape === shape)?.label ?? 'Mesh';
  const defaultScale: [number, number, number] =
    shape === 'cylinder' || shape === 'capsule'
      ? [0.7, 1.35, 0.7]
      : shape === 'torus'
      ? [1.15, 1.15, 1.15]
      : [0.85, 0.85, 0.85];
  return {
    id: `prim-${nowMs}-${Math.floor(Math.random() * 10000)}`,
    name: `${label} ${existingCount + 1}`,
    shape,
    parentPart,
    transform: {
      pos: getDefaultPrimitivePos(shape, parentPart, existingCount),
      scale: defaultScale,
      rot: shape === 'torus' && parentPart !== 'frame' ? [0, 90, 0] : [0, 0, 0],
    },
    color: '#f59e0b',
    materialStyle: 'frame',
  };
}

export function duplicateCustomPrimitive(
  source: CustomFramePrimitive,
  nowMs = Date.now()
): CustomFramePrimitive {
  return {
    ...source,
    id: `prim-${nowMs}-${Math.floor(Math.random() * 10000)}`,
    name: `${source.name.slice(0, 22)} Copy`,
    transform: {
      pos: [
        Math.min(1.25, source.transform.pos[0] + 0.03),
        Math.min(1.25, source.transform.pos[1] + 0.03),
        source.transform.pos[2],
      ],
      scale: [...source.transform.scale] as [number, number, number],
      rot: [...source.transform.rot] as [number, number, number],
    },
  };
}

export function normalizeCustomPrimitives(raw: unknown): CustomFramePrimitive[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const validShapes = new Set<PrimitiveShape>(['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule']);
  const validParents = new Set<PrimitiveParentPart>(['frame', 'frontWheel', 'rearWheel']);
  const validMats = new Set<PrimitiveMaterialStyle>(['frame', 'carbon', 'chrome', 'accent', 'custom']);
  const out: CustomFramePrimitive[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<CustomFramePrimitive> | null;
    if (!item || typeof item !== 'object') continue;
    const baseId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `prim-${i + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) id = `${baseId}-${suffix++}`;
    seen.add(id);

    const shape: PrimitiveShape = validShapes.has(item.shape as PrimitiveShape)
      ? (item.shape as PrimitiveShape)
      : 'box';
    const parentPart: PrimitiveParentPart = validParents.has(item.parentPart as PrimitiveParentPart)
      ? (item.parentPart as PrimitiveParentPart)
      : 'frame';
    const materialStyle: PrimitiveMaterialStyle = validMats.has(
      item.materialStyle as PrimitiveMaterialStyle
    )
      ? (item.materialStyle as PrimitiveMaterialStyle)
      : 'frame';

    out.push({
      id,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim().slice(0, 28)
          : `${shape.toUpperCase()} ${i + 1}`,
      shape,
      parentPart,
      transform: normalizePrimitiveTransform(item.transform),
      color: typeof item.color === 'string' && item.color.trim() ? item.color.trim() : '#f59e0b',
      materialStyle,
    });
  }
  return out;
}

export function createDefaultCustomFrame(name = 'Custom Track Proto', nowMs = Date.now()): CustomFrameDesign {
  return {
    id: `custom-frame-${nowMs}`,
    name: name.trim() || 'Custom Track Proto',
    description: '3D modeled frameset with custom XYZ tubes & attached figures.',
    baseFramesetId: 'tsunami-snm100',
    createdAt: nowMs,
    updatedAt: nowMs,
    chassisTransform: createIdentityTubeTransform(),
    tubes: {
      topTube: createIdentityTubeTransform(),
      downTube: { pos: [0, 0, 0], scale: [1.1, 1.0, 1.12], rot: [0, 0, 0] },
      seatTube: createIdentityTubeTransform(),
      headTube: createIdentityTubeTransform(),
      seatStays: createIdentityTubeTransform(),
      chainStays: createIdentityTubeTransform(),
      fork: createIdentityTubeTransform(),
    },
    primitives: [],
  };
}

export function duplicateStockFrameset(
  baseId: Exclude<FramesetId, 'custom'>,
  customName?: string,
  nowMs = Date.now()
): CustomFrameDesign {
  const stockMeta = FRAMESETS.find((f) => f.id === baseId);
  const label = (customName ?? `${stockMeta?.name ?? baseId} Lab`).trim().slice(0, 32);
  return {
    id: `custom-frame-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    name: label || 'Duplicated Frame',
    description: `Duplicated from ${stockMeta?.name ?? baseId} for custom 3D tube & fitment tuning.`,
    baseFramesetId: baseId,
    createdAt: nowMs,
    updatedAt: nowMs,
    chassisTransform: createIdentityTubeTransform(),
    tubes: {
      topTube: createIdentityTubeTransform(),
      downTube: createIdentityTubeTransform(),
      seatTube: createIdentityTubeTransform(),
      headTube: createIdentityTubeTransform(),
      seatStays: createIdentityTubeTransform(),
      chainStays: createIdentityTubeTransform(),
      fork: createIdentityTubeTransform(),
    },
    primitives: [],
  };
}

export function duplicateCustomFrameDesign(
  source: CustomFrameDesign,
  nowMs = Date.now()
): CustomFrameDesign {
  const copyTubes: Record<FrameTubeKey, TubeTransform3D> = {
    topTube: normalizeTubeTransform(source.tubes.topTube),
    downTube: normalizeTubeTransform(source.tubes.downTube),
    seatTube: normalizeTubeTransform(source.tubes.seatTube),
    headTube: normalizeTubeTransform(source.tubes.headTube),
    seatStays: normalizeTubeTransform(source.tubes.seatStays),
    chainStays: normalizeTubeTransform(source.tubes.chainStays),
    fork: normalizeTubeTransform(source.tubes.fork),
  };
  return {
    id: `custom-frame-${nowMs}-${Math.floor(Math.random() * 1000)}`,
    name: `${source.name.slice(0, 26)} Copy`,
    description: source.description,
    baseFramesetId: source.baseFramesetId,
    createdAt: nowMs,
    updatedAt: nowMs,
    chassisTransform: normalizeTubeTransform(source.chassisTransform),
    tubes: copyTubes,
    primitives: source.primitives.map((p, idx) => ({
      ...p,
      id: `prim-${nowMs}-${idx}-${Math.floor(Math.random() * 1000)}`,
      transform: normalizePrimitiveTransform(p.transform),
    })),
  };
}

export function normalizeCustomFrames(raw: unknown): CustomFrameDesign[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomFrameDesign[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<CustomFrameDesign> | null;
    if (!item || typeof item !== 'object') continue;
    const baseId =
      typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `custom-frame-${i + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) id = `${baseId}-${suffix++}`;
    seen.add(id);

    const tubesRaw = (item.tubes ?? {}) as Partial<Record<FrameTubeKey, TubeTransform3D>>;
    const tubes: Record<FrameTubeKey, TubeTransform3D> = {
      topTube: normalizeTubeTransform(tubesRaw.topTube),
      downTube: normalizeTubeTransform(tubesRaw.downTube),
      seatTube: normalizeTubeTransform(tubesRaw.seatTube),
      headTube: normalizeTubeTransform(tubesRaw.headTube),
      seatStays: normalizeTubeTransform(tubesRaw.seatStays),
      chainStays: normalizeTubeTransform(tubesRaw.chainStays),
      fork: normalizeTubeTransform(tubesRaw.fork),
    };

    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 32)
        : `Custom Frame ${i + 1}`;

    const validBase =
      typeof item.baseFramesetId === 'string' &&
      (item.baseFramesetId as string) !== 'custom' &&
      FRAMESETS.some((f) => f.id === item.baseFramesetId)
        ? (item.baseFramesetId as Exclude<FramesetId, 'custom'>)
        : 'tsunami-snm100';

    out.push({
      id,
      name,
      description:
        typeof item.description === 'string' && item.description.trim()
          ? item.description.trim().slice(0, 100)
          : 'Custom 3D geometric build.',
      baseFramesetId: validBase,
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
      chassisTransform: normalizeTubeTransform(item.chassisTransform),
      tubes,
      primitives: normalizeCustomPrimitives(item.primitives),
    });
  }
  return out;
}

export function loadCustomFrames(): CustomFrameDesign[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOM_FRAMES_KEY);
    if (!raw) return [];
    return normalizeCustomFrames(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomFrames(frames: CustomFrameDesign[]): CustomFrameDesign[] {
  const normalized = normalizeCustomFrames(frames);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_CUSTOM_FRAMES_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors cleanly
    }
  }
  return normalized;
}

export function upsertCustomFrame(
  frames: CustomFrameDesign[],
  draft: CustomFrameDesign,
  nowMs = Date.now()
): { frames: CustomFrameDesign[]; saved: CustomFrameDesign } {
  const clean: CustomFrameDesign = {
    ...draft,
    name: draft.name.trim().slice(0, 32) || 'Custom Frame',
    baseFramesetId:
      draft.baseFramesetId &&
      (draft.baseFramesetId as string) !== 'custom' &&
      FRAMESETS.some((f) => f.id === draft.baseFramesetId)
        ? draft.baseFramesetId
        : undefined,
    updatedAt: nowMs,
    chassisTransform: normalizeTubeTransform(draft.chassisTransform),
    tubes: {
      topTube: normalizeTubeTransform(draft.tubes.topTube),
      downTube: normalizeTubeTransform(draft.tubes.downTube),
      seatTube: normalizeTubeTransform(draft.tubes.seatTube),
      headTube: normalizeTubeTransform(draft.tubes.headTube),
      seatStays: normalizeTubeTransform(draft.tubes.seatStays),
      chainStays: normalizeTubeTransform(draft.tubes.chainStays),
      fork: normalizeTubeTransform(draft.tubes.fork),
    },
    primitives: normalizeCustomPrimitives(draft.primitives),
  };
  const exists = frames.some((f) => f.id === clean.id);
  const next = exists
    ? frames.map((f) => (f.id === clean.id ? clean : f))
    : [clean, ...frames];
  return { frames: saveCustomFrames(next), saved: clean };
}

export function deleteCustomFrame(
  frames: CustomFrameDesign[],
  id: string
): CustomFrameDesign[] {
  return saveCustomFrames(frames.filter((f) => f.id !== id));
}
