import {
  createDefaultDevMapEarningsMap,
  createDefaultDevStudioState,
  normalizeAudienceAvailability,
  normalizeDevAutoRigCharactersList,
  normalizeDevBikeTunesMap,
  normalizeDevCameraRigConfig,
  normalizeDevCharacterRigConfig,
  normalizeDevCharacterRigConfigsMap,
  normalizeDevMapEarningsMap,
  normalizeDevSprintRigConfig,
  normalizeDevSprintRigConfigsMap,
  normalizeDevTutorialConfig,
  normalizeDevTypographyConfig,
  normalizeStockClaimedMap,
  normalizeStockLimitsMap,
  VALID_DEV_MAP_IDS,
} from './devStudioMath.ts';
import type {
  DevArtworkSpec,
  DevAudienceAvailability,
  DevCustomBikeSpec,
  DevCustomPartSpec,
  DevCustomWheelsetSpec,
  DevImportedPartSpec,
  DevMapHdriSpec,
  DevStudioState,
} from './devStudioTypes.ts';
import { normalizeMapStudioScene } from './mapStudioMath.ts';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes.ts';
import type { MapId } from './types.ts';

export const CHUNK_SLICE_SIZE = 550_000;

export const FIRESTORE_PUBLIC_CONFIG_ALLOWED_KEYS = [
  'ownerUid',
  'version',
  'clientUpdatedAt',
  'availability',
  'pricing',
  'stockLimits',
  'stockClaimed',
  'sprintConfig',
  'mtbSprintConfig',
  'characterConfig',
  'cameraConfig',
  'bikeTunes',
  'versionState',
  'catalogItemIds',
  'createdAt',
  'updatedAt',
] as const;

const FIRESTORE_PUBLIC_ALLOWED_SET = new Set<string>(FIRESTORE_PUBLIC_CONFIG_ALLOWED_KEYS);

export function pickFirestorePublicConfigFields(
  fields: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (FIRESTORE_PUBLIC_ALLOWED_SET.has(k) && v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function sanitizeJsonValue<T>(value: T): T {
  if (value === null) return value;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') {
    return (Number.isFinite(value as unknown as number) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeJsonValue(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  if (t === 'object') {
    if (!isPlainRecord(value)) {
      return undefined as unknown as T;
    }
    const rec = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v === undefined) continue;
      const cleanVal = sanitizeJsonValue(v);
      if (cleanVal !== undefined) {
        out[k] = cleanVal;
      }
    }
    return out as T;
  }
  return undefined as unknown as T;
}

export function quickHashString(str: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(str.length / 512));
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}:${(h >>> 0).toString(16)}`;
}

export function canonicalJsonStringify(val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  if (typeof val === 'boolean' || typeof val === 'string') return JSON.stringify(val);
  if (Array.isArray(val)) {
    return `[${val.map((item) => (item === undefined ? 'null' : canonicalJsonStringify(item))).join(',')}]`;
  }
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const keys = Object.keys(rec)
      .filter((k) => rec[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(rec[k])}`).join(',')}}`;
  }
  return 'null';
}

export function haveStringArraysEqual(a: unknown, b: string[]): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function hasStudioItemContentChanged(
  existingDocData: Record<string, unknown> | null | undefined,
  nextItem: {
    kind: string;
    itemKey: string;
    data: Record<string, unknown>;
    chunkRefs: string[];
  }
): boolean {
  if (!existingDocData || typeof existingDocData !== 'object') return true;
  if (existingDocData.deleted !== false) return true;
  if (existingDocData.kind !== nextItem.kind) return true;
  if (existingDocData.itemKey !== nextItem.itemKey) return true;
  if (!haveStringArraysEqual(existingDocData.chunkRefs, nextItem.chunkRefs)) return true;
  const existingSanitized = sanitizeJsonValue(existingDocData.data ?? {});
  return canonicalJsonStringify(existingSanitized) !== canonicalJsonStringify(nextItem.data);
}

const PUBLIC_CONFIG_COMPARE_KEYS = [
  'version',
  'availability',
  'pricing',
  'stockLimits',
  'stockClaimed',
  'sprintConfig',
  'mtbSprintConfig',
  'sprintConfigs',
  'characterConfig',
  'characterConfigs',
  'cameraConfig',
  'bikeTunes',
  'mapStudioScenes',
  'mapStudioMeshes',
  'mapStudioTextures',
  'autoRigCharacters',
  'typography',
  'mapEarnings',
  'tutorial',
  'versionState',
  'catalogItemIds',
] as const;

export function hasPublicConfigContentChanged(
  existingPublicData: Record<string, unknown> | null | undefined,
  nextPublicFields: Record<string, unknown>
): boolean {
  if (!existingPublicData || typeof existingPublicData !== 'object') return true;
  for (const key of PUBLIC_CONFIG_COMPARE_KEYS) {
    const prevVal = sanitizeJsonValue(existingPublicData[key]);
    const nextVal = sanitizeJsonValue(nextPublicFields[key]);
    if (canonicalJsonStringify(prevVal) !== canonicalJsonStringify(nextVal)) {
      return true;
    }
  }
  return false;
}

export function toCloudStudioItemId(kind: string, rawKey: string): string {
  const safeKind = kind.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeKey = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const combined = `${safeKind}__${safeKey}`;
  if (combined.length <= 128) return combined;
  return `${combined.slice(0, 114)}_${quickHashString(combined).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`;
}

export function toCloudChunkId(itemId: string, partIndex: number, sliceIndex: number): string {
  const raw = `${itemId}__p${partIndex}__c${sliceIndex}`;
  if (raw.length <= 128) return raw;
  return `${raw.slice(0, 110)}_${quickHashString(raw).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`;
}

function sliceRecordEntries<T>(record: Record<string, T> | undefined, maxKeys: number): Record<string, T> {
  if (!record || !isPlainRecord(record)) return {};
  const entries = Object.entries(record).slice(0, maxKeys);
  return Object.fromEntries(entries);
}

export function buildCloudPublicConfigFields(
  ownerUid: string,
  state: DevStudioState,
  catalogItemIds: string[],
  createdAtValue: unknown,
  updatedAtValue: unknown = null
): Record<string, unknown> {
  const availabilityOut: Record<string, DevAudienceAvailability> = {};
  for (const [k, v] of Object.entries(state.availability ?? {}).slice(0, 500)) {
    availabilityOut[k] = normalizeAudienceAvailability(v, !k.startsWith('bike:dev:'));
  }

  const sprintByBike = sliceRecordEntries(
    normalizeDevSprintRigConfigsMap(state.sprintConfigs),
    200
  );
  const charByBike = sliceRecordEntries(
    normalizeDevCharacterRigConfigsMap(state.characterConfigs),
    200
  );

  const mapStudioScenesOut: Partial<Record<MapId, MapStudioScene>> = {};
  if (state.mapStudioScenes && typeof state.mapStudioScenes === 'object') {
    for (const [k, rawScene] of Object.entries(state.mapStudioScenes)) {
      const mId = k as MapId;
      if (!VALID_DEV_MAP_IDS.has(mId)) continue;
      mapStudioScenesOut[mId] = normalizeMapStudioScene(rawScene, mId);
    }
  }

  const cleanBody = sanitizeJsonValue({
    ownerUid,
    version: Math.max(1, Math.min(1000, Math.round(Number(state.version) || 1))),
    clientUpdatedAt: (state.updatedAt || new Date().toISOString()).slice(0, 64),
    availability: availabilityOut,
    pricing: sliceRecordEntries(state.pricing ?? {}, 500),
    stockLimits: sliceRecordEntries(normalizeStockLimitsMap(state.stockLimits), 500),
    stockClaimed: sliceRecordEntries(normalizeStockClaimedMap(state.stockClaimed), 500),
    sprintConfig: (() => {
      const baseSprint = normalizeDevSprintRigConfig(state.sprintConfig);
      return Object.keys(sprintByBike).length > 0 ? { ...baseSprint, byBike: sprintByBike } : baseSprint;
    })(),
    mtbSprintConfig: normalizeDevSprintRigConfig(state.mtbSprintConfig),
    sprintConfigs: sprintByBike,
    characterConfig: (() => {
      const baseChar = normalizeDevCharacterRigConfig(state.characterConfig);
      return Object.keys(charByBike).length > 0 ? { ...baseChar, byBike: charByBike } : baseChar;
    })(),
    characterConfigs: charByBike,
    cameraConfig: normalizeDevCameraRigConfig(state.cameraConfig),
    bikeTunes: sliceRecordEntries(normalizeDevBikeTunesMap(state.bikeTunes), 200),
    mapStudioScenes: mapStudioScenesOut,
    mapStudioMeshes: Array.isArray(state.mapStudioMeshes) ? state.mapStudioMeshes.slice(0, 120) : [],
    mapStudioTextures: Array.isArray(state.mapStudioTextures) ? state.mapStudioTextures.slice(0, 200) : [],
    autoRigCharacters: normalizeDevAutoRigCharactersList(state.autoRigCharacters).slice(0, 40),
    typography: normalizeDevTypographyConfig(state.typography),
    mapEarnings: {
      ...createDefaultDevMapEarningsMap(),
      ...normalizeDevMapEarningsMap(state.mapEarnings),
    },
    tutorial: normalizeDevTutorialConfig(state.tutorial),
    versionState: {
      currentVersion: state.versionState?.currentVersion ?? '1.0.0',
      releases: (state.versionState?.releases ?? []).slice(0, 40),
    },
    catalogItemIds: catalogItemIds.slice(0, 250),
  });

  return {
    ...cleanBody,
    createdAt: createdAtValue,
    updatedAt: updatedAtValue,
  };
}

export interface ChunkedPayloadEntry {
  chunkId: string;
  index: number;
  data: string;
}

export function splitPayloadToChunks(
  itemId: string,
  partIndex: number,
  rawPayload: string
): ChunkedPayloadEntry[] {
  if (!rawPayload) return [];
  const out: ChunkedPayloadEntry[] = [];
  let offset = 0;
  let sliceIdx = 0;
  while (offset < rawPayload.length) {
    const slice = rawPayload.slice(offset, offset + CHUNK_SLICE_SIZE);
    out.push({
      chunkId: toCloudChunkId(itemId, partIndex, sliceIdx),
      index: sliceIdx,
      data: slice,
    });
    offset += CHUNK_SLICE_SIZE;
    sliceIdx += 1;
  }
  return out;
}

export type CatalogStudioItemKind =
  | 'customBike'
  | 'stockOverride'
  | 'customWheelset'
  | 'customPart'
  | 'mapHdri'
  | 'customArtwork';

export type AnyCloudStudioItemKind = CatalogStudioItemKind | 'rawAsset';

export const CATALOG_STUDIO_ITEM_KINDS = new Set<string>([
  'customBike',
  'stockOverride',
  'customWheelset',
  'customPart',
  'mapHdri',
  'customArtwork',
]);

export interface ExtractedStudioItem {
  itemId: string;
  kind: AnyCloudStudioItemKind;
  itemKey: string;
  data: Record<string, unknown>;
  chunks: ChunkedPayloadEntry[];
}

function stripPartPayloadForItem(
  itemId: string,
  part: DevImportedPartSpec,
  partIndex: number,
  chunksOut: ChunkedPayloadEntry[]
): DevImportedPartSpec & { __chunkCount?: number; __partIndex?: number } {
  const raw = typeof part.payloadData === 'string' ? part.payloadData : '';
  if (raw.length <= 24_000) {
    return part;
  }
  const partChunks = splitPayloadToChunks(itemId, partIndex, raw);
  chunksOut.push(...partChunks);
  return {
    ...part,
    payloadData: '',
    __partIndex: partIndex,
    __chunkCount: partChunks.length,
  };
}

export function extractStudioItemsForCloud(state: DevStudioState): ExtractedStudioItem[] {
  const items: ExtractedStudioItem[] = [];

  for (const bike of (state.customBikes ?? []).slice(0, 60)) {
    const itemId = toCloudStudioItemId('customBike', bike.id);
    const chunks: ChunkedPayloadEntry[] = [];
    const strippedParts = (bike.importedParts ?? []).map((p, idx) =>
      stripPartPayloadForItem(itemId, p, idx, chunks)
    );
    items.push({
      itemId,
      kind: 'customBike',
      itemKey: bike.id.slice(0, 128),
      data: sanitizeJsonValue({ ...bike, importedParts: strippedParts }) as unknown as Record<string, unknown>,
      chunks,
    });
  }

  for (const [stockId, ov] of Object.entries(state.stockBikeOverrides ?? {}).slice(0, 60)) {
    const itemId = toCloudStudioItemId('stockOverride', stockId);
    const chunks: ChunkedPayloadEntry[] = [];
    const strippedParts = (ov.importedParts ?? []).map((p, idx) =>
      stripPartPayloadForItem(itemId, p, idx, chunks)
    );
    items.push({
      itemId,
      kind: 'stockOverride',
      itemKey: stockId.slice(0, 128),
      data: sanitizeJsonValue({ ...ov, importedParts: strippedParts }) as unknown as Record<string, unknown>,
      chunks,
    });
  }

  for (const ws of (state.customWheelsets ?? []).slice(0, 60)) {
    const itemId = toCloudStudioItemId('customWheelset', ws.id);
    const chunks: ChunkedPayloadEntry[] = [];
    const front = ws.frontWheelPart
      ? stripPartPayloadForItem(itemId, ws.frontWheelPart, 0, chunks)
      : null;
    const rear = ws.rearWheelPart
      ? stripPartPayloadForItem(itemId, ws.rearWheelPart, 1, chunks)
      : null;
    items.push({
      itemId,
      kind: 'customWheelset',
      itemKey: ws.id.slice(0, 128),
      data: sanitizeJsonValue({
        ...ws,
        frontWheelPart: front,
        rearWheelPart: rear,
      }) as unknown as Record<string, unknown>,
      chunks,
    });
  }

  for (const part of (state.customParts ?? []).slice(0, 80)) {
    const itemId = toCloudStudioItemId('customPart', part.id);
    const chunks: ChunkedPayloadEntry[] = [];
    const stripped = stripPartPayloadForItem(itemId, part.part, 0, chunks);
    items.push({
      itemId,
      kind: 'customPart',
      itemKey: part.id.slice(0, 128),
      data: sanitizeJsonValue({ ...part, part: stripped }) as unknown as Record<string, unknown>,
      chunks,
    });
  }

  for (const [mapId, hdri] of Object.entries(state.mapHdris ?? {}).slice(0, 20)) {
    if (!hdri) continue;
    const itemId = toCloudStudioItemId('mapHdri', mapId);
    const chunks: ChunkedPayloadEntry[] = [];
    const raw = typeof hdri.payloadData === 'string' ? hdri.payloadData : '';
    let strippedHdri: Record<string, unknown> = { ...hdri };
    if (raw.length > 24_000) {
      const hdriChunks = splitPayloadToChunks(itemId, 0, raw);
      chunks.push(...hdriChunks);
      strippedHdri = {
        ...hdri,
        payloadData: '',
        __partIndex: 0,
        __chunkCount: hdriChunks.length,
      };
    }
    items.push({
      itemId,
      kind: 'mapHdri',
      itemKey: mapId.slice(0, 128),
      data: sanitizeJsonValue(strippedHdri),
      chunks,
    });
  }

  for (const art of (state.customArtworks ?? []).slice(0, 40)) {
    const itemId = toCloudStudioItemId('customArtwork', art.id);
    const chunks: ChunkedPayloadEntry[] = [];
    const raw = typeof art.path === 'string' ? art.path : '';
    let strippedArt: Record<string, unknown> = { ...art };
    if (raw.length > 24_000) {
      const artChunks = splitPayloadToChunks(itemId, 0, raw);
      chunks.push(...artChunks);
      strippedArt = {
        ...art,
        path: '',
        __partIndex: 0,
        __chunkCount: artChunks.length,
      };
    }
    items.push({
      itemId,
      kind: 'customArtwork',
      itemKey: art.id.slice(0, 128),
      data: sanitizeJsonValue(strippedArt),
      chunks,
    });
  }

  return items;
}

export function applyHydratedItemToState(
  state: DevStudioState,
  kind: string,
  itemKey: string,
  hydratedData: Record<string, unknown>
): void {
  if (kind === 'customBike') {
    state.customBikes.push(hydratedData as unknown as DevCustomBikeSpec);
  } else if (kind === 'stockOverride') {
    state.stockBikeOverrides[itemKey] = hydratedData as unknown as DevCustomBikeSpec;
  } else if (kind === 'customWheelset') {
    state.customWheelsets.push(hydratedData as unknown as DevCustomWheelsetSpec);
  } else if (kind === 'customPart') {
    const spec = hydratedData as unknown as DevCustomPartSpec;
    if (spec.part) state.customParts.push(spec);
  } else if (kind === 'mapHdri') {
    state.mapHdris[itemKey as MapId] = hydratedData as unknown as DevMapHdriSpec;
  } else if (kind === 'customArtwork') {
    state.customArtworks.push(hydratedData as unknown as DevArtworkSpec);
  }
}

export function createBaseStudioStateFromPublicData(
  publicData: Record<string, unknown>
): DevStudioState {
  const clientUpdatedAt =
    typeof publicData.clientUpdatedAt === 'string' && publicData.clientUpdatedAt
      ? publicData.clientUpdatedAt
      : new Date().toISOString();
  const base = createDefaultDevStudioState(clientUpdatedAt);

  const mapStudioScenes: Partial<Record<MapId, MapStudioScene>> = {};
  if (publicData.mapStudioScenes && typeof publicData.mapStudioScenes === 'object') {
    for (const [k, rawScene] of Object.entries(
      publicData.mapStudioScenes as Record<string, unknown>
    )) {
      const mId = k as MapId;
      if (!VALID_DEV_MAP_IDS.has(mId)) continue;
      mapStudioScenes[mId] = normalizeMapStudioScene(rawScene, mId);
    }
  }

  return {
    ...base,
    version: typeof publicData.version === 'number' ? publicData.version : base.version,
    availability:
      (publicData.availability as Record<string, DevAudienceAvailability>) ?? base.availability,
    pricing: (publicData.pricing as Record<string, number>) ?? base.pricing,
    stockLimits: (publicData.stockLimits as Record<string, number>) ?? {},
    stockClaimed: (publicData.stockClaimed as Record<string, number>) ?? {},
    mapStudioScenes,
    mapStudioMeshes: Array.isArray(publicData.mapStudioMeshes)
      ? (publicData.mapStudioMeshes as MapStudioMeshAsset[])
      : [],
    mapStudioTextures: Array.isArray(publicData.mapStudioTextures)
      ? (publicData.mapStudioTextures as MapStudioTextureAsset[])
      : [],
    autoRigCharacters: normalizeDevAutoRigCharactersList(publicData.autoRigCharacters),
    typography: publicData.typography
      ? normalizeDevTypographyConfig(publicData.typography)
      : base.typography,
    mapEarnings:
      publicData.mapEarnings && typeof publicData.mapEarnings === 'object'
        ? {
            ...createDefaultDevMapEarningsMap(),
            ...normalizeDevMapEarningsMap(publicData.mapEarnings),
          }
        : base.mapEarnings,
    tutorial: publicData.tutorial
      ? normalizeDevTutorialConfig(publicData.tutorial)
      : base.tutorial,
    sprintConfig: normalizeDevSprintRigConfig(
      publicData.sprintConfig as DevStudioState['sprintConfig']
    ),
    mtbSprintConfig: normalizeDevSprintRigConfig(
      publicData.mtbSprintConfig as DevStudioState['mtbSprintConfig']
    ),
    sprintConfigs: normalizeDevSprintRigConfigsMap(
      (publicData.sprintConfigs as DevStudioState['sprintConfigs']) ??
        (publicData.sprintConfig && typeof publicData.sprintConfig === 'object'
          ? (publicData.sprintConfig as { byBike?: DevStudioState['sprintConfigs'] }).byBike
          : undefined)
    ),
    characterConfig: normalizeDevCharacterRigConfig(
      publicData.characterConfig as DevStudioState['characterConfig']
    ),
    characterConfigs: normalizeDevCharacterRigConfigsMap(
      (publicData.characterConfigs as DevStudioState['characterConfigs']) ??
        (publicData.characterConfig && typeof publicData.characterConfig === 'object'
          ? (publicData.characterConfig as { byBike?: DevStudioState['characterConfigs'] }).byBike
          : undefined)
    ),
    cameraConfig: normalizeDevCameraRigConfig(
      publicData.cameraConfig as DevStudioState['cameraConfig']
    ),
    bikeTunes: normalizeDevBikeTunesMap(publicData.bikeTunes as DevStudioState['bikeTunes']),
    versionState: (publicData.versionState as DevStudioState['versionState']) ?? base.versionState,
    updatedAt: clientUpdatedAt,
  };
}

export function reassembleChunksSync(
  itemId: string,
  partIndex: number,
  chunkCount: number,
  chunksMap: Record<string, string>
): string {
  if (chunkCount <= 0) return '';
  const slices: string[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const cid = toCloudChunkId(itemId, partIndex, i);
    const val = chunksMap[cid];
    if (typeof val !== 'string') return '';
    slices.push(val);
  }
  return slices.join('');
}

export function hydratePartSync(
  itemId: string,
  rawPart: unknown,
  chunksMap: Record<string, string>
): DevImportedPartSpec | null {
  if (!rawPart || typeof rawPart !== 'object') return null;
  const rec = rawPart as DevImportedPartSpec & {
    __partIndex?: number;
    __chunkCount?: number;
  };
  let payloadData = typeof rec.payloadData === 'string' ? rec.payloadData : '';
  if (!payloadData && typeof rec.__chunkCount === 'number' && rec.__chunkCount > 0) {
    payloadData = reassembleChunksSync(
      itemId,
      typeof rec.__partIndex === 'number' ? rec.__partIndex : 0,
      rec.__chunkCount,
      chunksMap
    );
    if (!payloadData && !rec.payloadUrl) return null;
  }
  const { __partIndex: _pi, __chunkCount: _cc, ...cleanPart } = rec;
  return {
    ...cleanPart,
    payloadData,
  };
}

export function hydrateCatalogItemSync(
  itemId: string,
  kind: CatalogStudioItemKind,
  rawData: Record<string, unknown>,
  chunksMap: Record<string, string>
): Record<string, unknown> | null {
  if (kind === 'customBike' || kind === 'stockOverride') {
    const bike = rawData as unknown as DevCustomBikeSpec;
    const rawParts = bike.importedParts ?? [];
    const hydratedParts = rawParts.map((p) => hydratePartSync(itemId, p, chunksMap));
    if (hydratedParts.some((p) => p === null)) return null;
    return {
      ...bike,
      importedParts: hydratedParts.filter((p): p is DevImportedPartSpec => p !== null),
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'customWheelset') {
    const ws = rawData as unknown as DevCustomWheelsetSpec;
    const front = ws.frontWheelPart
      ? hydratePartSync(itemId, ws.frontWheelPart, chunksMap)
      : null;
    const rear = ws.rearWheelPart
      ? hydratePartSync(itemId, ws.rearWheelPart, chunksMap)
      : null;
    if ((ws.frontWheelPart && !front) || (ws.rearWheelPart && !rear)) return null;
    return {
      ...ws,
      frontWheelPart: front,
      rearWheelPart: rear,
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'customPart') {
    const cp = rawData as unknown as DevCustomPartSpec;
    const hydratedPart = hydratePartSync(itemId, cp.part, chunksMap);
    if (!hydratedPart) return null;
    return {
      ...cp,
      part: hydratedPart,
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'mapHdri') {
    const hdri = rawData as unknown as DevMapHdriSpec & {
      __partIndex?: number;
      __chunkCount?: number;
    };
    let payloadData = typeof hdri.payloadData === 'string' ? hdri.payloadData : '';
    if (!payloadData && typeof hdri.__chunkCount === 'number' && hdri.__chunkCount > 0) {
      payloadData = reassembleChunksSync(
        itemId,
        typeof hdri.__partIndex === 'number' ? hdri.__partIndex : 0,
        hdri.__chunkCount,
        chunksMap
      );
      if (!payloadData && !hdri.payloadUrl) return null;
    }
    const { __partIndex: _pi, __chunkCount: _cc, ...cleanHdri } = hdri;
    return {
      ...cleanHdri,
      payloadData,
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'customArtwork') {
    const art = rawData as unknown as DevArtworkSpec & {
      __partIndex?: number;
      __chunkCount?: number;
    };
    let artPath = typeof art.path === 'string' ? art.path : '';
    if (!artPath && typeof art.__chunkCount === 'number' && art.__chunkCount > 0) {
      artPath = reassembleChunksSync(
        itemId,
        typeof art.__partIndex === 'number' ? art.__partIndex : 0,
        art.__chunkCount,
        chunksMap
      );
      if (!artPath) return null;
    }
    const { __partIndex: _pi, __chunkCount: _cc, ...cleanArt } = art;
    return {
      ...cleanArt,
      path: artPath,
    } as unknown as Record<string, unknown>;
  }
  return null;
}

export function extractAssetFilenameFromUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  const prefix = '/api/dev/assets/';
  if (!trimmed.startsWith(prefix)) return null;
  const rawSegment = trimmed.slice(prefix.length).split('?')[0];
  try {
    const decoded = decodeURIComponent(rawSegment);
    if (!decoded || decoded.includes('/') || decoded.includes('\\') || decoded.startsWith('.')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function collectReferencedDevAssetFilenames(
  state: Partial<DevStudioState> | null | undefined
): Set<string> {
  const filenames = new Set<string>();
  const addUrl = (url: unknown) => {
    const fn = extractAssetFilenameFromUrl(url);
    if (fn) filenames.add(fn);
  };
  const scanPart = (part: DevImportedPartSpec | null | undefined) => {
    if (!part) return;
    addUrl(part.payloadUrl);
    if (part.materialOverrides && typeof part.materialOverrides === 'object') {
      for (const mo of Object.values(part.materialOverrides)) {
        if (!mo) continue;
        addUrl(mo.mapDataUri);
        addUrl(mo.alphaMapDataUri);
        addUrl(mo.roughnessMapDataUri);
        addUrl(mo.metalnessMapDataUri);
        addUrl(mo.normalMapDataUri);
        addUrl(mo.displacementMapDataUri);
      }
    }
  };
  for (const bike of state?.customBikes ?? []) {
    for (const part of bike.importedParts ?? []) scanPart(part);
  }
  for (const ov of Object.values(state?.stockBikeOverrides ?? {})) {
    for (const part of ov?.importedParts ?? []) scanPart(part);
  }
  for (const ws of state?.customWheelsets ?? []) {
    scanPart(ws.frontWheelPart);
    scanPart(ws.rearWheelPart);
  }
  for (const cp of state?.customParts ?? []) {
    scanPart(cp.part);
  }
  for (const hdri of Object.values(state?.mapHdris ?? {})) {
    addUrl(hdri?.payloadUrl);
  }
  for (const art of state?.customArtworks ?? []) {
    addUrl(art.path);
  }
  for (const charSpec of state?.autoRigCharacters ?? []) {
    addUrl(charSpec.payloadUrl);
    for (const cloth of charSpec.clothing ?? []) {
      addUrl(cloth.payloadUrl);
    }
  }
  for (const mesh of state?.mapStudioMeshes ?? []) {
    addUrl(mesh.payloadUrl);
  }
  for (const tex of state?.mapStudioTextures ?? []) {
    addUrl(tex.payloadUrl);
  }
  return filenames;
}
