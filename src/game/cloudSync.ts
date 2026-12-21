import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  authFetch,
  db,
  FIRESTORE_ENABLED,
  handleFirestoreError,
  isCloudAdminUser,
  isFirebaseConfigured,
  isFirestoreCircuitOpen,
  OperationType,
  tripFirestoreCircuitBreaker,
  type CloudUser,
} from '../firebase';
import type { CategoryBikeBuilds, SavedBikeBuild } from './bikeBuilds';
import {
  createDefaultDevStudioState,
  toPublicDevState,
} from './devStudioMath';
import type {
  DevArtworkSpec,
  DevCustomBikeSpec,
  DevCustomPartSpec,
  DevCustomWheelsetSpec,
  DevImportedPartSpec,
  DevMapHdriSpec,
  DevPublicState,
  DevStudioState,
} from './devStudioTypes';
import {
  applyHydratedItemToState,
  buildCloudPublicConfigFields,
  canonicalJsonStringify,
  type ChunkedPayloadEntry,
  createBaseStudioStateFromPublicData,
  type ExtractedStudioItem,
  extractStudioItemsForCloud,
  hasPublicConfigContentChanged,
  hasStudioItemContentChanged,
  haveStringArraysEqual,
  isPlainRecord,
  pickFirestorePublicConfigFields,
  quickHashString,
  sanitizeJsonValue,
  toCloudChunkId,
  toCloudStudioItemId,
} from './devStudioCloudCodec';
import type { AccountBackupPayload, PlayerAccountPublic } from './accountTypes';
import type { CustomFrameDesign } from './customFrames';
import type { CustomHandlebarDesign } from './customHandlebars';
import { getRankTier, mergePlayerProgressionData, type PlayerProgression } from './playerStats';
import type { BikeConfig, GameSettings } from './types';
import {
  computeItemVersionTag,
  deleteLocalItem,
  emitLocalAssetSyncProgress,
  estimateValueByteSize,
  getAllLocalItems,
  getLocalAssetBlob,
  getLocalItem,
  getLocalManifest,
  getLocalPlayerData,
  putLocalAssetBlob,
  putLocalItem,
  putLocalManifest,
  putLocalPlayerData,
  planIncrementalCatalogSync,
  requestPersistentLocalStorage,
  runWithConcurrency,
} from './localAssetCache';
import { encodeArrayBufferToBase64 } from './devCustomModels';

export {
  canonicalJsonStringify,
  hasPublicConfigContentChanged,
  hasStudioItemContentChanged,
  haveStringArraysEqual,
};

export interface PlayerCloudSavePayload {
  bestScore: number;
  progression: PlayerProgression;
  bikeConfig: BikeConfig;
  categoryBuilds: CategoryBikeBuilds;
  savedBuilds: SavedBikeBuild[];
  customFrames: CustomFrameDesign[];
  customHandlebars: CustomHandlebarDesign[];
  settings: GameSettings;
  linkedUsername: string;
  linkedBetaCode: string;
  accountBackup?: AccountBackupPayload;
  clientUpdatedAt: string;
}

const PUBLIC_STUDIO_READ_TTL_MS = 15_000;
export const PENDING_PLAYER_CLOUD_SAVE_KEY = 'brakeless_pending_cloud_save_v1';

export interface PendingPlayerCloudSaveRecord {
  uid: string;
  save: PlayerCloudSavePayload;
  queuedAt: string;
  reason?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PLAYER_SAVE_DIFF_KEYS = [
  'bestScore',
  'progression',
  'bikeConfig',
  'categoryBuilds',
  'savedBuilds',
  'customFrames',
  'customHandlebars',
  'settings',
  'linkedUsername',
  'linkedBetaCode',
  'accountBackup',
] as const;

let lastSavedPlayerSaveHash = '';
let lastSavedLeaderboardSig = '';
let lastSyncedDevStudioHash = '';
const knownCreatedPlayerSaves = new Set<string>();
const knownCreatedLeaderboards = new Set<string>();
const lastSavedPlayerSaveFieldsByUid = new Map<string, Record<string, string>>();
const lastSyncedStudioItemMeta = new Map<
  string,
  { contentHash: string; chunkRefs: string[]; clientUpdatedAt: string; updatedAt: unknown }
>();

function getDefaultLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

function buildPlayerSaveCleanBody(save: PlayerCloudSavePayload): Record<string, unknown> {
  return sanitizeFirestoreValue({
    bestScore: Math.max(0, Math.round(Number(save.bestScore) || 0)),
    progression: save.progression,
    bikeConfig: save.bikeConfig,
    categoryBuilds: save.categoryBuilds,
    savedBuilds: (save.savedBuilds ?? []).slice(0, 60),
    customFrames: (save.customFrames ?? []).slice(0, 40),
    customHandlebars: (save.customHandlebars ?? []).slice(0, 40),
    settings: save.settings,
    linkedUsername: (save.linkedUsername || '').slice(0, 64),
    linkedBetaCode: (save.linkedBetaCode || '').slice(0, 32),
    ...(save.accountBackup ? { accountBackup: save.accountBackup } : {}),
  });
}

function hashPlayerSaveFields(cleanBody: Record<string, unknown>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const key of PLAYER_SAVE_DIFF_KEYS) {
    if (cleanBody[key] !== undefined) {
      map[key] = canonicalJsonStringify(cleanBody[key]);
    }
  }
  return map;
}

/**
 * Pure field-level diff for playerSaves so Firestore updateDoc only writes
 * top-level fields whose canonical value actually changed.
 */
export function diffPlayerSaveFields(
  prevFieldHashes: Record<string, string> | undefined,
  nextCleanBody: Record<string, unknown>
): { changedFields: Record<string, unknown>; changedKeys: string[]; nextFieldHashes: Record<string, string> } {
  const nextFieldHashes = hashPlayerSaveFields(nextCleanBody);
  const changedFields: Record<string, unknown> = {};
  const changedKeys: string[] = [];
  for (const key of PLAYER_SAVE_DIFF_KEYS) {
    if (nextCleanBody[key] === undefined) continue;
    const prevVal = prevFieldHashes?.[key];
    const nextVal = nextFieldHashes[key];
    if (prevVal !== nextVal) {
      changedFields[key] = nextCleanBody[key];
      changedKeys.push(key);
    }
  }
  return { changedFields, changedKeys, nextFieldHashes };
}

export async function savePlayerSaveToLocalCache(
  playerKey: string,
  save: PlayerCloudSavePayload
): Promise<boolean> {
  if (!playerKey) return false;
  try {
    const cleanKey = `player-save:${playerKey}`;
    const now = new Date().toISOString();
    const recordData = save as unknown as Record<string, unknown>;
    await putLocalPlayerData({
      playerKey: cleanKey,
      data: recordData,
      byteSize: estimateValueByteSize(recordData),
      updatedAt: typeof save.clientUpdatedAt === 'string' && save.clientUpdatedAt ? save.clientUpdatedAt : now,
      savedAt: now,
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadPlayerSaveFromLocalCache(
  playerKey: string
): Promise<PlayerCloudSavePayload | null> {
  if (!playerKey) return null;
  try {
    const rec = await getLocalPlayerData(`player-save:${playerKey}`);
    if (!rec || !rec.data || typeof rec.data !== 'object') return null;
    const d = rec.data as Partial<PlayerCloudSavePayload>;
    if (!d.progression || !d.bikeConfig || !d.settings) return null;
    return {
      bestScore: typeof d.bestScore === 'number' ? d.bestScore : 0,
      progression: d.progression,
      bikeConfig: d.bikeConfig,
      categoryBuilds: d.categoryBuilds as CategoryBikeBuilds,
      savedBuilds: Array.isArray(d.savedBuilds) ? d.savedBuilds : [],
      customFrames: Array.isArray(d.customFrames) ? d.customFrames : [],
      customHandlebars: Array.isArray(d.customHandlebars) ? d.customHandlebars : [],
      settings: d.settings,
      linkedUsername: typeof d.linkedUsername === 'string' ? d.linkedUsername : '',
      linkedBetaCode: typeof d.linkedBetaCode === 'string' ? d.linkedBetaCode : '',
      ...(d.accountBackup && typeof d.accountBackup === 'object'
        ? { accountBackup: d.accountBackup }
        : {}),
      clientUpdatedAt:
        typeof d.clientUpdatedAt === 'string' && d.clientUpdatedAt
          ? d.clientUpdatedAt
          : rec.updatedAt || rec.savedAt,
    };
  } catch {
    return null;
  }
}

export function savePendingPlayerCloudSave(
  uid: string,
  save: PlayerCloudSavePayload,
  reason?: string,
  storage: StorageLike | null = getDefaultLocalStorage()
): boolean {
  if (!uid) return false;
  // Mirror into IndexedDB so larger saves survive even if localStorage hits quota.
  void savePlayerSaveToLocalCache(uid, save);
  if (!storage) return false;
  try {
    const record: PendingPlayerCloudSaveRecord = {
      uid,
      save,
      queuedAt: new Date().toISOString(),
      ...(reason ? { reason: reason.slice(0, 160) } : {}),
    };
    storage.setItem(PENDING_PLAYER_CLOUD_SAVE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingPlayerCloudSave(
  uid?: string,
  storage: StorageLike | null = getDefaultLocalStorage()
): PendingPlayerCloudSaveRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_PLAYER_CLOUD_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPlayerCloudSaveRecord;
    if (!parsed || typeof parsed !== 'object' || !parsed.uid || !parsed.save) return null;
    if (uid && parsed.uid !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingPlayerCloudSave(
  uid?: string,
  storage: StorageLike | null = getDefaultLocalStorage()
): void {
  if (!storage) return;
  try {
    if (uid) {
      const existing = loadPendingPlayerCloudSave(undefined, storage);
      if (existing && existing.uid !== uid) return;
    }
    storage.removeItem(PENDING_PLAYER_CLOUD_SAVE_KEY);
  } catch {
    // ignore
  }
}

export function hasPendingPlayerCloudSave(
  uid?: string,
  storage: StorageLike | null = getDefaultLocalStorage()
): boolean {
  return loadPendingPlayerCloudSave(uid, storage) !== null;
}

interface PublicStudioLoadPayload {
  studioState: DevStudioState;
  clientUpdatedAt: string;
}

let inflightPublicStudioLoad: Promise<PublicStudioLoadPayload | null> | null = null;
let cachedPublicStudioLoad: (PublicStudioLoadPayload & { fetchedAt: number }) | null = null;

export function clearCloudSyncCaches(): void {
  lastSavedPlayerSaveHash = '';
  lastSavedLeaderboardSig = '';
  lastSyncedDevStudioHash = '';
  knownCreatedPlayerSaves.clear();
  knownCreatedLeaderboards.clear();
  lastSavedPlayerSaveFieldsByUid.clear();
  lastSyncedStudioItemMeta.clear();
  inflightPublicStudioLoad = null;
  cachedPublicStudioLoad = null;
}

function invalidatePublicStudioLoadCache(): void {
  cachedPublicStudioLoad = null;
}

export function sanitizeFirestoreValue<T>(val: T): T {
  return sanitizeJsonValue(val);
}

export function toFirestoreStudioItemId(kind: string, rawKey: string): string {
  return toCloudStudioItemId(kind, rawKey);
}

function toChunkId(itemId: string, partIndex: number, sliceIndex: number): string {
  return toCloudChunkId(itemId, partIndex, sliceIndex);
}

export function buildPublicConfigDocFields(
  ownerUid: string,
  state: DevStudioState,
  catalogItemIds: string[],
  createdAtValue: unknown,
  updatedAtValue: unknown = null
): Record<string, unknown> {
  return buildCloudPublicConfigFields(ownerUid, state, catalogItemIds, createdAtValue, updatedAtValue);
}

let cloudSqlKnownDisabled = false;

class CloudSqlUnavailableError extends Error {
  constructor(message = 'Cloud SQL database is not configured.') {
    super(message);
    this.name = 'CloudSqlUnavailableError';
  }
}

function isCloudSqlUnavailableStatus(status: number, bodyError?: unknown): boolean {
  if (status === 503) return true;
  if (typeof bodyError === 'string') {
    const lower = bodyError.toLowerCase();
    return lower.includes('cloud database is not configured') || lower.includes('cloud sql');
  }
  return false;
}

function extractStudioItems(state: DevStudioState): ExtractedStudioItem[] {
  return extractStudioItemsForCloud(state);
}

async function cloudGetJson(
  url: string,
  useAuth = false
): Promise<{ exists: boolean; data: Record<string, unknown> | null }> {
  if (cloudSqlKnownDisabled) {
    throw new CloudSqlUnavailableError();
  }
  const res = useAuth ? await authFetch(url) : await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (isCloudSqlUnavailableStatus(res.status, body?.error)) {
      cloudSqlKnownDisabled = true;
      throw new CloudSqlUnavailableError(
        typeof body?.error === 'string' ? body.error : undefined
      );
    }
    throw new Error(
      typeof body?.error === 'string' && body.error
        ? `${body.error} (${res.status})`
        : `Cloud request failed (${res.status})`
    );
  }
  const payload = (await res.json().catch(() => ({}))) as {
    exists?: boolean;
    data?: Record<string, unknown> | null;
  };
  return {
    exists: Boolean(payload.exists && payload.data),
    data: payload.data ?? null,
  };
}

async function cloudPutJson(url: string, body: unknown): Promise<Record<string, unknown>> {
  if (cloudSqlKnownDisabled) {
    throw new CloudSqlUnavailableError();
  }
  const res = await authFetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    if (isCloudSqlUnavailableStatus(res.status, errBody?.error)) {
      cloudSqlKnownDisabled = true;
      throw new CloudSqlUnavailableError(
        typeof errBody?.error === 'string' ? errBody.error : undefined
      );
    }
    throw new Error(
      typeof errBody?.error === 'string' && errBody.error
        ? `${errBody.error} (${res.status})`
        : `Cloud save failed (${res.status})`
    );
  }
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

async function cloudDeleteJson(url: string): Promise<void> {
  if (cloudSqlKnownDisabled) {
    throw new CloudSqlUnavailableError();
  }
  const res = await authFetch(url, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) {
    const errBody = await res.json().catch(() => ({}));
    if (isCloudSqlUnavailableStatus(res.status, errBody?.error)) {
      cloudSqlKnownDisabled = true;
      throw new CloudSqlUnavailableError(
        typeof errBody?.error === 'string' ? errBody.error : undefined
      );
    }
    throw new Error(
      typeof errBody?.error === 'string' && errBody.error
        ? `${errBody.error} (${res.status})`
        : `Cloud delete failed (${res.status})`
    );
  }
}

async function cloudGetHydratedItemJson(
  itemId: string
): Promise<{ exists: boolean; data: Record<string, unknown> | null; chunks: Record<string, string> }> {
  if (cloudSqlKnownDisabled) {
    throw new CloudSqlUnavailableError();
  }
  const url = `/api/cloud/dev-studio/items/${encodeURIComponent(itemId)}/hydrated`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (isCloudSqlUnavailableStatus(res.status, body?.error)) {
      cloudSqlKnownDisabled = true;
      throw new CloudSqlUnavailableError(
        typeof body?.error === 'string' ? body.error : undefined
      );
    }
    throw new Error(
      typeof body?.error === 'string' && body.error
        ? `${body.error} (${res.status})`
        : `Cloud request failed (${res.status})`
    );
  }
  const payload = (await res.json().catch(() => ({}))) as {
    exists?: boolean;
    data?: Record<string, unknown> | null;
    chunks?: Record<string, string> | null;
  };
  return {
    exists: Boolean(payload.exists && payload.data),
    data: payload.data ?? null,
    chunks: payload.chunks && typeof payload.chunks === 'object' ? payload.chunks : {},
  };
}

function isNonRetryableFirestoreError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${(error as { code?: string }).code ?? ''} ${error.message}`.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('permission-denied') ||
    msg.includes('unauthenticated') ||
    msg.includes('invalid-argument')
  );
}

async function getChunkWithSingleRetryFromFirestore(chunkId: string, chunkPath: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await getDoc(doc(db!, 'devStudioChunks', chunkId));
    } catch (error) {
      lastError = error;
      if (attempt === 0 && !isNonRetryableFirestoreError(error)) {
        const delayMs = 120 + Math.floor(Math.random() * 140);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      handleFirestoreError(error, OperationType.GET, chunkPath);
    }
  }
  handleFirestoreError(lastError, OperationType.GET, chunkPath);
}

async function reassembleChunkedPayload(
  itemId: string,
  partIndex: number,
  chunkCount: number,
  preloadedChunks?: Record<string, string>
): Promise<string> {
  if (chunkCount <= 0) return '';
  const parts: string[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const chunkId = toChunkId(itemId, partIndex, i);
    const inMemory = preloadedChunks?.[chunkId];
    if (typeof inMemory === 'string') {
      parts.push(inMemory);
      continue;
    }
    if (cloudSqlKnownDisabled && db) {
      const snap = await getChunkWithSingleRetryFromFirestore(chunkId, `devStudioChunks/${chunkId}`);
      if (!snap || !snap.exists()) return '';
      const val = snap.data()?.data;
      if (typeof val !== 'string') return '';
      parts.push(val);
      continue;
    }
    const chunkPath = `/api/cloud/dev-studio/chunks/${encodeURIComponent(chunkId)}`;
    let snap: { exists: boolean; data: Record<string, unknown> | null };
    try {
      snap = await cloudGetJson(chunkPath, false);
    } catch (error) {
      if (error instanceof CloudSqlUnavailableError && db) {
        const fsSnap = await getChunkWithSingleRetryFromFirestore(chunkId, `devStudioChunks/${chunkId}`);
        if (!fsSnap || !fsSnap.exists()) return '';
        const val = fsSnap.data()?.data;
        if (typeof val !== 'string') return '';
        parts.push(val);
        continue;
      }
      handleFirestoreError(error, OperationType.GET, chunkPath);
    }
    if (!snap.exists || !snap.data) {
      return '';
    }
    const val = snap.data.data;
    if (typeof val !== 'string') {
      return '';
    }
    parts.push(val);
  }
  return parts.length === chunkCount ? parts.join('') : '';
}

async function hydratePartFromChunks(
  itemId: string,
  rawPart: unknown,
  preloadedChunks?: Record<string, string>
): Promise<DevImportedPartSpec | null> {
  if (!rawPart || typeof rawPart !== 'object') return null;
  const rec = rawPart as DevImportedPartSpec & {
    __partIndex?: number;
    __chunkCount?: number;
  };
  let payloadData = typeof rec.payloadData === 'string' ? rec.payloadData : '';
  if (!payloadData && typeof rec.__chunkCount === 'number' && rec.__chunkCount > 0) {
    payloadData = await reassembleChunkedPayload(
      itemId,
      typeof rec.__partIndex === 'number' ? rec.__partIndex : 0,
      rec.__chunkCount,
      preloadedChunks
    );
    if (!payloadData) return null;
  }
  const { __partIndex: _pi, __chunkCount: _cc, ...cleanPart } = rec;
  return {
    ...cleanPart,
    payloadData,
  };
}

async function resolvePartPayloadForCloudUpload(
  part: DevImportedPartSpec | null | undefined
): Promise<DevImportedPartSpec | null> {
  if (!part) return null;
  if (typeof part.payloadData === 'string' && part.payloadData.length > 0) {
    return part;
  }
  const blobKeyByPart = `part:${part.id}`;
  const blobKeyByUrl = part.payloadUrl ?? '';
  let raw: ArrayBuffer | string | null = null;
  const cachedByPart = await getLocalAssetBlob(blobKeyByPart);
  if (cachedByPart?.payload) raw = cachedByPart.payload;
  if (!raw && blobKeyByUrl) {
    const cachedByUrl = await getLocalAssetBlob(blobKeyByUrl);
    if (cachedByUrl?.payload) raw = cachedByUrl.payload;
  }
  if (!raw && part.payloadUrl) {
    try {
      const res = await fetch(part.payloadUrl);
      if (res.ok) {
        raw = part.format === 'glb' ? await res.arrayBuffer() : await res.text();
        await putLocalAssetBlob({
          blobKey: blobKeyByUrl,
          format: part.format === 'obj' ? 'obj' : 'glb',
          payload: raw,
          byteSize: estimateValueByteSize(raw),
          versionTag: part.payloadUrl || part.id || '1',
          savedAt: new Date().toISOString(),
        });
      }
    } catch {
      // leave empty if unreachable
    }
  }
  if (!raw) return part;
  const payloadData =
    typeof raw === 'string' ? raw : encodeArrayBufferToBase64(raw);
  return { ...part, payloadData };
}

async function ensurePartPayloadsLoadedForCloudUpload(
  state: DevStudioState
): Promise<DevStudioState> {
  const customBikes = await Promise.all(
    (state.customBikes ?? []).map(async (bike) => ({
      ...bike,
      importedParts: (
        await Promise.all((bike.importedParts ?? []).map((p) => resolvePartPayloadForCloudUpload(p)))
      ).filter((p): p is DevImportedPartSpec => p !== null),
    }))
  );
  const stockEntries = await Promise.all(
    Object.entries(state.stockBikeOverrides ?? {}).map(async ([k, ov]) => [
      k,
      {
        ...ov,
        importedParts: (
          await Promise.all((ov.importedParts ?? []).map((p) => resolvePartPayloadForCloudUpload(p)))
        ).filter((p): p is DevImportedPartSpec => p !== null),
      },
    ] as const)
  );
  const customWheelsets = await Promise.all(
    (state.customWheelsets ?? []).map(async (ws) => ({
      ...ws,
      frontWheelPart: await resolvePartPayloadForCloudUpload(ws.frontWheelPart),
      rearWheelPart: await resolvePartPayloadForCloudUpload(ws.rearWheelPart),
    }))
  );
  const customParts = (
    await Promise.all(
      (state.customParts ?? []).map(async (cp) => {
        const resolved = await resolvePartPayloadForCloudUpload(cp.part);
        return resolved ? { ...cp, part: resolved } : null;
      })
    )
  ).filter((cp): cp is DevCustomPartSpec => cp !== null);

  return {
    ...state,
    customBikes,
    stockBikeOverrides: Object.fromEntries(stockEntries),
    customWheelsets,
    customParts,
  };
}

async function mirrorPublicConfigToFirestore(
  ownerUid: string,
  publicFieldsWithoutTimestamps: Record<string, unknown>
): Promise<void> {
  if (!db || isFirestoreCircuitOpen()) return;
  const firestoreSafe = pickFirestorePublicConfigFields(publicFieldsWithoutTimestamps);
  try {
    const ref = doc(db, 'devStudio', 'public');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const {
        ownerUid: _ignoredOwner,
        createdAt: _ignoredCreated,
        updatedAt: _ignoredUpdated,
        ...updatePayload
      } = firestoreSafe;
      await updateDoc(ref, {
        ...updatePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...firestoreSafe,
        ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
  }
}

async function mirrorAccountsBackupToFirestore(
  ownerUid: string,
  cleanAccounts: unknown,
  clientUpdatedAt: string
): Promise<void> {
  if (!db || isFirestoreCircuitOpen()) return;
  try {
    const ref = doc(db, 'devStudioBackups', 'accounts');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        accounts: cleanAccounts,
        clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid,
        accounts: cleanAccounts,
        clientUpdatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
  }
}

async function syncDevStudioDirectlyToFirestore(
  user: CloudUser,
  studioState: DevStudioState,
  extracted: ExtractedStudioItem[],
  catalogItemIds: string[],
  clientUpdatedAt: string,
  studioHash: string,
  options: { includeAccountsBackup?: boolean; force?: boolean } = {}
): Promise<{ syncedItems: number; skippedPublic: boolean }> {
  if (!FIRESTORE_ENABLED || !db) {
    throw new Error('Firestore is not configured.');
  }

  let itemsMutatedCount = 0;
  const syncedLocalItemVersions = new Map<
    string,
    { clientUpdatedAt: string; updatedAt: unknown }
  >();

  for (const item of extracted) {
    const itemPath = `devStudioItems/${item.itemId}`;
    const itemRef = doc(db, 'devStudioItems', item.itemId);
    const chunkRefs = item.chunks.map((c) => c.chunkId).slice(0, 64);
    const itemContentHash = quickHashString(
      canonicalJsonStringify({
        kind: item.kind,
        itemKey: item.itemKey,
        data: item.data,
        chunkRefs,
        chunkLengths: item.chunks.map((c) => `${c.chunkId}:${c.data.length}`),
      })
    );

    const cachedMeta = lastSyncedStudioItemMeta.get(item.itemId);
    if (!options.force && cachedMeta && cachedMeta.contentHash === itemContentHash) {
      syncedLocalItemVersions.set(item.itemId, {
        clientUpdatedAt: cachedMeta.clientUpdatedAt,
        updatedAt: cachedMeta.updatedAt,
      });
      continue;
    }

    let existingItemOwnerUid = user.uid;
    let itemExists = false;
    let existingItemData: Record<string, unknown> | undefined;
    try {
      const existingSnap = await getDoc(itemRef);
      if (existingSnap.exists()) {
        itemExists = true;
        existingItemData = existingSnap.data() as Record<string, unknown>;
        const owner = existingItemData?.ownerUid;
        if (typeof owner === 'string' && owner) existingItemOwnerUid = owner;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, itemPath);
    }

    const itemChanged =
      !itemExists ||
      hasStudioItemContentChanged(existingItemData, {
        kind: item.kind,
        itemKey: item.itemKey,
        data: item.data,
        chunkRefs,
      });

    if (!itemChanged && !options.force) {
      const verClientUpdatedAt =
        typeof existingItemData?.clientUpdatedAt === 'string'
          ? existingItemData.clientUpdatedAt
          : clientUpdatedAt;
      lastSyncedStudioItemMeta.set(item.itemId, {
        contentHash: itemContentHash,
        chunkRefs,
        clientUpdatedAt: verClientUpdatedAt,
        updatedAt: existingItemData?.updatedAt,
      });
      syncedLocalItemVersions.set(item.itemId, {
        clientUpdatedAt: verClientUpdatedAt,
        updatedAt: existingItemData?.updatedAt,
      });
      continue;
    }

    const existingChunkRefs = Array.isArray(existingItemData?.chunkRefs)
      ? (existingItemData!.chunkRefs as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];

    const chunksToWrite: Array<{ chunk: ChunkedPayloadEntry; exists: boolean }> = [];
    if (item.chunks.length > 0) {
      const chunkChecks = await Promise.all(
        item.chunks.map(async (chunk) => {
          try {
            const cSnap = await getDoc(doc(db!, 'devStudioChunks', chunk.chunkId));
            if (!cSnap.exists()) return { chunk, exists: false, needsWrite: true };
            const cData = cSnap.data();
            const identical =
              cData?.data === chunk.data &&
              cData?.parentItemId === item.itemId &&
              cData?.index === chunk.index;
            return { chunk, exists: true, needsWrite: !identical };
          } catch {
            return { chunk, exists: false, needsWrite: true };
          }
        })
      );
      for (const check of chunkChecks) {
        if (check.needsWrite) {
          chunksToWrite.push({ chunk: check.chunk, exists: check.exists });
        }
      }
    }

    if (!itemChanged && chunksToWrite.length === 0) {
      syncedLocalItemVersions.set(item.itemId, {
        clientUpdatedAt:
          typeof existingItemData?.clientUpdatedAt === 'string'
            ? existingItemData.clientUpdatedAt
            : clientUpdatedAt,
        updatedAt: existingItemData?.updatedAt,
      });
      continue;
    }

    try {
      if (!itemExists) {
        await setDoc(itemRef, {
          ownerUid: user.uid,
          kind: item.kind,
          itemKey: item.itemKey,
          data: item.data,
          chunkRefs,
          deleted: false,
          clientUpdatedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(itemRef, {
          data: item.data,
          chunkRefs,
          deleted: false,
          clientUpdatedAt,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, itemExists ? OperationType.UPDATE : OperationType.CREATE, itemPath);
    }

    for (let i = 0; i < chunksToWrite.length; i += 4) {
      const sliceBatch = chunksToWrite.slice(i, i + 4);
      const batch = writeBatch(db);
      for (const entry of sliceBatch) {
        const chunk = entry.chunk;
        const chunkRef = doc(db, 'devStudioChunks', chunk.chunkId);
        if (entry.exists) {
          batch.update(chunkRef, {
            data: chunk.data,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(chunkRef, {
            ownerUid: existingItemOwnerUid,
            parentItemId: item.itemId,
            index: chunk.index,
            data: chunk.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `devStudioChunks/${sliceBatch[0].chunk.chunkId}`);
      }
    }

    const activeChunkIdSet = new Set(chunkRefs);
    for (const oldChunkId of existingChunkRefs) {
      if (!activeChunkIdSet.has(oldChunkId)) {
        await deleteDoc(doc(db, 'devStudioChunks', oldChunkId)).catch(() => {});
      }
    }

    itemsMutatedCount += 1;
    lastSyncedStudioItemMeta.set(item.itemId, {
      contentHash: itemContentHash,
      chunkRefs,
      clientUpdatedAt,
      updatedAt: undefined,
    });
    syncedLocalItemVersions.set(item.itemId, {
      clientUpdatedAt,
      updatedAt: undefined,
    });
  }

  const publicPath = 'devStudio/public';
  const publicRef = doc(db, 'devStudio', 'public');
  let publicExists = false;
  let existingPublicData: Record<string, unknown> | undefined;
  try {
    const publicSnap = await getDoc(publicRef);
    if (publicSnap.exists()) {
      publicExists = true;
      existingPublicData = publicSnap.data() as Record<string, unknown>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  const activeCatalogSet = new Set(catalogItemIds);
  const previousCatalogIds = Array.isArray(existingPublicData?.catalogItemIds)
    ? (existingPublicData!.catalogItemIds as unknown[]).filter(
        (x): x is string => typeof x === 'string'
      )
    : [];
  let removedAnyCatalogItem = false;
  for (const prevId of previousCatalogIds) {
    if (activeCatalogSet.has(prevId)) continue;
    removedAnyCatalogItem = true;
    try {
      const prevItemRef = doc(db, 'devStudioItems', prevId);
      const prevSnap = await getDoc(prevItemRef);
      if (prevSnap.exists()) {
        const prevChunks = Array.isArray(prevSnap.data()?.chunkRefs)
          ? (prevSnap.data()!.chunkRefs as unknown[]).filter((c): c is string => typeof c === 'string')
          : [];
        for (const chunkId of prevChunks) {
          await deleteDoc(doc(db, 'devStudioChunks', chunkId)).catch(() => {});
        }
        await deleteDoc(prevItemRef);
      }
    } catch {
      // continue cleanup
    }
  }

  const candidatePublicFields = pickFirestorePublicConfigFields(
    buildPublicConfigDocFields(user.uid, studioState, catalogItemIds, null, null)
  );
  const publicConfigChanged =
    !publicExists ||
    itemsMutatedCount > 0 ||
    removedAnyCatalogItem ||
    hasPublicConfigContentChanged(existingPublicData, candidatePublicFields);

  let skippedPublic = false;
  if (publicConfigChanged) {
    try {
      if (!publicExists) {
        await setDoc(publicRef, {
          ...candidatePublicFields,
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const {
          ownerUid: _ignoredOwner,
          createdAt: _ignoredCreated,
          updatedAt: _ignoredUpdated,
          ...updatePayload
        } = candidatePublicFields;
        await updateDoc(publicRef, {
          ...updatePayload,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, publicExists ? OperationType.UPDATE : OperationType.CREATE, publicPath);
    }
  } else {
    skippedPublic = true;
  }

  if (options.includeAccountsBackup && Array.isArray(studioState.accounts)) {
    const backupPath = 'devStudioBackups/accounts';
    const backupRef = doc(db, 'devStudioBackups', 'accounts');
    const cleanAccounts = sanitizeFirestoreValue(studioState.accounts.slice(0, 1000));
    let backupExists = false;
    let existingBackupAccounts: unknown = undefined;
    try {
      const bSnap = await getDoc(backupRef);
      if (bSnap.exists()) {
        backupExists = true;
        existingBackupAccounts = bSnap.data()?.accounts;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, backupPath);
    }

    const accountsChanged =
      !backupExists ||
      canonicalJsonStringify(sanitizeFirestoreValue(existingBackupAccounts)) !==
        canonicalJsonStringify(cleanAccounts);

    if (accountsChanged) {
      try {
        if (!backupExists) {
          await setDoc(backupRef, {
            ownerUid: user.uid,
            accounts: cleanAccounts,
            clientUpdatedAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(backupRef, {
            accounts: cleanAccounts,
            clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, backupExists ? OperationType.UPDATE : OperationType.CREATE, backupPath);
      }
    }
  }

  if (itemsMutatedCount > 0 || !skippedPublic) {
    invalidatePublicStudioLoadCache();
  }

  try {
    await requestPersistentLocalStorage();
    for (const item of extracted) {
      const chunkRefs = item.chunks.map((c) => c.chunkId).slice(0, 64);
      const ver = syncedLocalItemVersions.get(item.itemId);
      const itemClientUpdatedAt = ver?.clientUpdatedAt ?? clientUpdatedAt;
      const versionTag = computeItemVersionTag(itemClientUpdatedAt, chunkRefs, ver?.updatedAt);
      await putLocalItem({
        itemId: item.itemId,
        kind: item.kind,
        itemKey: item.itemKey,
        versionTag,
        data: item.data,
        byteSize: estimateValueByteSize(item.data),
        updatedAt: itemClientUpdatedAt,
      });
    }
    const manifestClientUpdatedAt = skippedPublic
      ? (typeof existingPublicData?.clientUpdatedAt === 'string'
          ? existingPublicData.clientUpdatedAt
          : clientUpdatedAt)
      : clientUpdatedAt;
    await putLocalManifest({
      key: 'cloud-public',
      clientUpdatedAt: manifestClientUpdatedAt,
      catalogItemIds: catalogItemIds.slice(0, 250),
      publicConfig: buildPublicConfigDocFields(user.uid, studioState, catalogItemIds, null, null),
      savedAt: new Date().toISOString(),
    });
  } catch {
    // non-fatal local cache write error
  }

  lastSyncedDevStudioHash = studioHash;
  return { syncedItems: itemsMutatedCount, skippedPublic };
}

export async function syncDevStudioToFirestore(
  user: CloudUser,
  studioState: DevStudioState,
  options: { includeAccountsBackup?: boolean; force?: boolean } = {}
): Promise<{ syncedItems: number; skippedPublic: boolean }> {
  if (!isFirebaseConfigured()) {
    throw new Error('Cloud authentication is not configured.');
  }
  if (!isCloudAdminUser(user)) {
    throw new Error('Cloud Admin permissions required to sync Developer Studio.');
  }

  const studioHash = quickHashString(
    canonicalJsonStringify({
      updatedAt: studioState.updatedAt,
      version: studioState.version,
      availability: studioState.availability ?? {},
      pricing: studioState.pricing ?? {},
      stockLimits: studioState.stockLimits ?? {},
      stockClaimed: studioState.stockClaimed ?? {},
      sprintConfig: studioState.sprintConfig ?? null,
      sprintConfigs: studioState.sprintConfigs ?? {},
      mtbSprintConfig: studioState.mtbSprintConfig ?? null,
      characterConfig: studioState.characterConfig ?? null,
      characterConfigs: studioState.characterConfigs ?? {},
      cameraConfig: studioState.cameraConfig ?? null,
      bikeTunes: studioState.bikeTunes ?? {},
      mapStudioScenes: studioState.mapStudioScenes ?? {},
      mapStudioMeshes: studioState.mapStudioMeshes ?? [],
      mapStudioTextures: studioState.mapStudioTextures ?? [],
      typography: studioState.typography ?? null,
      mapEarnings: studioState.mapEarnings ?? null,
      tutorial: studioState.tutorial ?? null,
      versionState: studioState.versionState ?? null,
      bikes: (studioState.customBikes ?? []).map((b) => `${b.id}:${b.updatedAt}`),
      stockOverrides: Object.values(studioState.stockBikeOverrides ?? {}).map((b) => `${b.id}:${b.updatedAt}`),
      ws: (studioState.customWheelsets ?? []).map((w) => `${w.id}:${w.updatedAt}`),
      parts: (studioState.customParts ?? []).map((p) => `${p.id}:${p.updatedAt}`),
      hdris: Object.entries(studioState.mapHdris ?? {}).map(([k, h]) => `${k}:${h?.updatedAt ?? ''}`),
      art: (studioState.customArtworks ?? []).map((a) => `${a.id}:${a.createdAt}`),
      autoRigs: (studioState.autoRigCharacters ?? []).map((r) => `${r.id}:${r.updatedAt}`),
      accounts: options.includeAccountsBackup ? (studioState.accounts?.length ?? 0) : 0,
    })
  );

  if (!options.force && studioHash === lastSyncedDevStudioHash) {
    return { syncedItems: 0, skippedPublic: true };
  }

  const uploadReadyState = await ensurePartPayloadsLoadedForCloudUpload(studioState);
  const extracted = extractStudioItems(uploadReadyState);
  const catalogItemIds = extracted.map((e) => e.itemId);
  const clientUpdatedAt = (studioState.updatedAt || new Date().toISOString()).slice(0, 64);

  if (cloudSqlKnownDisabled) {
    return syncDevStudioDirectlyToFirestore(
      user,
      studioState,
      extracted,
      catalogItemIds,
      clientUpdatedAt,
      studioHash,
      options
    );
  }

  let itemsMutatedCount = 0;
  const syncedLocalItemVersions = new Map<
    string,
    { clientUpdatedAt: string; updatedAt: unknown }
  >();

  // 1. Delta-sync each 3D mesh DevStudioItem + batched chunks directly to Cloud SQL
  //    (3D binary chunks never touch Firestore to avoid 429 quota exhaustion).
  for (const item of extracted) {
    const itemPath = `/api/cloud/dev-studio/items/${encodeURIComponent(item.itemId)}`;
    const chunkRefs = item.chunks.map((c) => c.chunkId).slice(0, 64);
    const itemContentHash = quickHashString(
      canonicalJsonStringify({
        kind: item.kind,
        itemKey: item.itemKey,
        data: item.data,
        chunkRefs,
        chunkLengths: item.chunks.map((c) => `${c.chunkId}:${c.data.length}`),
      })
    );

    const cachedMeta = lastSyncedStudioItemMeta.get(item.itemId);
    if (!options.force && cachedMeta && cachedMeta.contentHash === itemContentHash) {
      syncedLocalItemVersions.set(item.itemId, {
        clientUpdatedAt: cachedMeta.clientUpdatedAt,
        updatedAt: cachedMeta.updatedAt,
      });
      continue;
    }

    let itemExists = false;
    let existingItemData: Record<string, unknown> | undefined;
    let existingChunksMap: Record<string, string> = {};
    try {
      const existingSnap = await cloudGetHydratedItemJson(item.itemId);
      if (existingSnap.exists && existingSnap.data) {
        itemExists = true;
        existingItemData = existingSnap.data;
        existingChunksMap = existingSnap.chunks;
      }
    } catch (error) {
      if (error instanceof CloudSqlUnavailableError) {
        return syncDevStudioDirectlyToFirestore(
          user,
          studioState,
          extracted,
          catalogItemIds,
          clientUpdatedAt,
          studioHash,
          options
        );
      }
      handleFirestoreError(error, OperationType.GET, itemPath);
    }

    const itemChanged =
      !itemExists ||
      hasStudioItemContentChanged(existingItemData, {
        kind: item.kind,
        itemKey: item.itemKey,
        data: item.data,
        chunkRefs,
      });

    const existingChunkRefs = Array.isArray(existingItemData?.chunkRefs)
      ? (existingItemData!.chunkRefs as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];

    const chunksToWrite: ChunkedPayloadEntry[] = [];
    for (const chunk of item.chunks) {
      if (existingChunksMap[chunk.chunkId] !== chunk.data) {
        chunksToWrite.push(chunk);
      }
    }

    if (!itemChanged && chunksToWrite.length === 0 && !options.force) {
      const verClientUpdatedAt =
        typeof existingItemData?.clientUpdatedAt === 'string'
          ? existingItemData.clientUpdatedAt
          : clientUpdatedAt;
      lastSyncedStudioItemMeta.set(item.itemId, {
        contentHash: itemContentHash,
        chunkRefs,
        clientUpdatedAt: verClientUpdatedAt,
        updatedAt: existingItemData?.updatedAt,
      });
      syncedLocalItemVersions.set(item.itemId, {
        clientUpdatedAt: verClientUpdatedAt,
        updatedAt: existingItemData?.updatedAt,
      });
      continue;
    }

    try {
      await cloudPutJson(itemPath, {
        kind: item.kind,
        itemKey: item.itemKey,
        data: item.data,
        chunkRefs,
        deleted: false,
        clientUpdatedAt,
      });
    } catch (error) {
      if (error instanceof CloudSqlUnavailableError) {
        return syncDevStudioDirectlyToFirestore(
          user,
          studioState,
          extracted,
          catalogItemIds,
          clientUpdatedAt,
          studioHash,
          options
        );
      }
      handleFirestoreError(error, itemExists ? OperationType.UPDATE : OperationType.CREATE, itemPath);
    }

    // Batch-upload changed chunks (up to 8 slices / ~4.4MB per request)
    const BATCH_UPLOAD_SIZE = 8;
    for (let offset = 0; offset < chunksToWrite.length; offset += BATCH_UPLOAD_SIZE) {
      const slice = chunksToWrite.slice(offset, offset + BATCH_UPLOAD_SIZE);
      const batchPath = '/api/cloud/dev-studio/chunks/batch';
      try {
        await cloudPutJson(batchPath, {
          chunks: slice.map((chunk) => ({
            chunkId: chunk.chunkId,
            parentItemId: item.itemId,
            index: chunk.index,
            data: chunk.data,
          })),
        });
      } catch (error) {
        if (error instanceof CloudSqlUnavailableError) {
          return syncDevStudioDirectlyToFirestore(
            user,
            studioState,
            extracted,
            catalogItemIds,
            clientUpdatedAt,
            studioHash,
            options
          );
        }
        handleFirestoreError(error, OperationType.WRITE, batchPath);
      }
    }

    const activeChunkIdSet = new Set(chunkRefs);
    for (const oldChunkId of existingChunkRefs) {
      if (!activeChunkIdSet.has(oldChunkId)) {
        await cloudDeleteJson(
          `/api/cloud/dev-studio/chunks/${encodeURIComponent(oldChunkId)}`
        ).catch(() => {});
      }
    }

    itemsMutatedCount += 1;
    lastSyncedStudioItemMeta.set(item.itemId, {
      contentHash: itemContentHash,
      chunkRefs,
      clientUpdatedAt,
      updatedAt: undefined,
    });
    syncedLocalItemVersions.set(item.itemId, {
      clientUpdatedAt,
      updatedAt: undefined,
    });
  }

  // 2. Sync dev-studio/public config to Cloud SQL and delete removed items
  const publicPath = '/api/cloud/dev-studio/public';
  let publicExists = false;
  let existingPublicData: Record<string, unknown> | undefined;
  try {
    const publicSnap = await cloudGetJson(publicPath, false);
    if (publicSnap.exists && publicSnap.data) {
      publicExists = true;
      existingPublicData = publicSnap.data;
    }
  } catch (error) {
    if (error instanceof CloudSqlUnavailableError) {
      return syncDevStudioDirectlyToFirestore(
        user,
        studioState,
        extracted,
        catalogItemIds,
        clientUpdatedAt,
        studioHash,
        options
      );
    }
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  const activeCatalogSet = new Set(catalogItemIds);
  const previousCatalogIds = Array.isArray(existingPublicData?.catalogItemIds)
    ? (existingPublicData!.catalogItemIds as unknown[]).filter(
        (x): x is string => typeof x === 'string'
      )
    : [];
  let removedAnyCatalogItem = false;
  for (const prevId of previousCatalogIds) {
    if (activeCatalogSet.has(prevId)) continue;
    removedAnyCatalogItem = true;
    await cloudDeleteJson(
      `/api/cloud/dev-studio/items/${encodeURIComponent(prevId)}`
    ).catch(() => {});
  }

  const candidatePublicFields = buildPublicConfigDocFields(
    user.uid,
    studioState,
    catalogItemIds,
    null,
    null
  );
  const publicConfigChanged =
    !publicExists ||
    itemsMutatedCount > 0 ||
    removedAnyCatalogItem ||
    hasPublicConfigContentChanged(existingPublicData, candidatePublicFields);

  let skippedPublic = false;
  if (publicConfigChanged) {
    try {
      await cloudPutJson(publicPath, candidatePublicFields);
    } catch (error) {
      if (error instanceof CloudSqlUnavailableError) {
        return syncDevStudioDirectlyToFirestore(
          user,
          studioState,
          extracted,
          catalogItemIds,
          clientUpdatedAt,
          studioHash,
          options
        );
      }
      handleFirestoreError(error, publicExists ? OperationType.UPDATE : OperationType.CREATE, publicPath);
    }
    // Lightweight metadata mirror to Firestore (no binary mesh chunks)
    void mirrorPublicConfigToFirestore(user.uid, candidatePublicFields);
  } else {
    skippedPublic = true;
  }

  // 3. Optionally sync admin-only accounts roster backup (Cloud SQL primary + Firestore mirror)
  if (options.includeAccountsBackup && Array.isArray(studioState.accounts)) {
    const backupPath = '/api/cloud/dev-studio/backups/accounts';
    const cleanAccounts = sanitizeFirestoreValue(studioState.accounts.slice(0, 1000));
    let backupExists = false;
    let existingBackupAccounts: unknown = undefined;
    try {
      const bSnap = await cloudGetJson(backupPath, true);
      if (bSnap.exists && bSnap.data) {
        backupExists = true;
        existingBackupAccounts = bSnap.data.accounts;
      }
    } catch (error) {
      if (error instanceof CloudSqlUnavailableError) {
        await mirrorAccountsBackupToFirestore(user.uid, cleanAccounts, clientUpdatedAt);
      } else {
        handleFirestoreError(error, OperationType.GET, backupPath);
      }
    }

    if (!cloudSqlKnownDisabled) {
      const accountsChanged =
        !backupExists ||
        canonicalJsonStringify(sanitizeFirestoreValue(existingBackupAccounts)) !==
          canonicalJsonStringify(cleanAccounts);

      if (accountsChanged) {
        try {
          await cloudPutJson(backupPath, {
            accounts: cleanAccounts,
            clientUpdatedAt,
          });
        } catch (error) {
          if (!(error instanceof CloudSqlUnavailableError)) {
            handleFirestoreError(error, backupExists ? OperationType.UPDATE : OperationType.CREATE, backupPath);
          }
        }
        void mirrorAccountsBackupToFirestore(user.uid, cleanAccounts, clientUpdatedAt);
      }
    }
  }

  if (itemsMutatedCount > 0 || !skippedPublic) {
    invalidatePublicStudioLoadCache();
  }

  try {
    await requestPersistentLocalStorage();
    for (const item of extracted) {
      const chunkRefs = item.chunks.map((c) => c.chunkId).slice(0, 64);
      const ver = syncedLocalItemVersions.get(item.itemId);
      const itemClientUpdatedAt = ver?.clientUpdatedAt ?? clientUpdatedAt;
      const versionTag = computeItemVersionTag(itemClientUpdatedAt, chunkRefs, ver?.updatedAt);
      await putLocalItem({
        itemId: item.itemId,
        kind: item.kind,
        itemKey: item.itemKey,
        versionTag,
        data: item.data,
        byteSize: estimateValueByteSize(item.data),
        updatedAt: itemClientUpdatedAt,
      });
    }
    const manifestClientUpdatedAt = skippedPublic
      ? (typeof existingPublicData?.clientUpdatedAt === 'string'
          ? existingPublicData.clientUpdatedAt
          : clientUpdatedAt)
      : clientUpdatedAt;
    await putLocalManifest({
      key: 'cloud-public',
      clientUpdatedAt: manifestClientUpdatedAt,
      catalogItemIds: catalogItemIds.slice(0, 250),
      publicConfig: buildPublicConfigDocFields(user.uid, studioState, catalogItemIds, null, null),
      savedAt: new Date().toISOString(),
    });
  } catch {
    // non-fatal local cache write error
  }

  lastSyncedDevStudioHash = studioHash;
  return { syncedItems: itemsMutatedCount, skippedPublic };
}

export async function wipeUploadedMeshesInFirestore(
  user: CloudUser
): Promise<{ deletedItems: number }> {
  if (!isFirebaseConfigured() || !isCloudAdminUser(user)) {
    return { deletedItems: 0 };
  }
  if (!cloudSqlKnownDisabled) {
    const res = await authFetch('/api/cloud/dev-studio/wipe-meshes', {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { deletedItems?: number };
      lastSyncedDevStudioHash = '';
      invalidatePublicStudioLoadCache();
      if (db && !isFirestoreCircuitOpen()) {
        void updateDoc(doc(db, 'devStudio', 'public'), {
          catalogItemIds: [],
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          tripFirestoreCircuitBreaker(err);
        });
      }
      return { deletedItems: Number(data.deletedItems) || 0 };
    }
    const errBody = await res.json().catch(() => ({}));
    if (!isCloudSqlUnavailableStatus(res.status, errBody?.error)) {
      throw new Error(
        typeof errBody?.error === 'string' ? errBody.error : `Wipe failed (${res.status})`
      );
    }
    cloudSqlKnownDisabled = true;
  }

  if (!db) return { deletedItems: 0 };
  const publicRef = doc(db, 'devStudio', 'public');
  const publicSnap = await getDoc(publicRef);
  if (!publicSnap.exists()) {
    return { deletedItems: 0 };
  }
  const pubData = publicSnap.data() ?? {};
  const catalogIds = Array.isArray(pubData.catalogItemIds)
    ? (pubData.catalogItemIds as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];

  let deletedItems = 0;
  for (const itemId of catalogIds) {
    try {
      const itemRef = doc(db, 'devStudioItems', itemId);
      const itemSnap = await getDoc(itemRef);
      if (itemSnap.exists()) {
        const itemData = itemSnap.data() ?? {};
        const chunkRefs = Array.isArray(itemData.chunkRefs)
          ? (itemData.chunkRefs as unknown[]).filter((c): c is string => typeof c === 'string')
          : [];
        for (const chunkId of chunkRefs) {
          await deleteDoc(doc(db, 'devStudioChunks', chunkId)).catch(() => {});
        }
        await deleteDoc(itemRef);
        deletedItems += 1;
      }
    } catch {
      // continue clearing remaining items
    }
  }

  await updateDoc(publicRef, {
    catalogItemIds: [],
    clientUpdatedAt: new Date().toISOString().slice(0, 64),
    updatedAt: serverTimestamp(),
  });
  lastSyncedDevStudioHash = '';
  invalidatePublicStudioLoadCache();
  return { deletedItems };
}

function describeStudioItemKind(kind: string, data: Record<string, unknown>): string {
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : '';
  if (name) return name;
  if (kind === 'customBike') return 'Custom bike';
  if (kind === 'stockOverride') return 'Bike override';
  if (kind === 'customWheelset') return 'Custom wheelset';
  if (kind === 'customPart') return 'Custom part';
  if (kind === 'mapHdri') return 'Map HDRI';
  if (kind === 'customArtwork') return 'Artwork';
  return 'Asset';
}

// applyHydratedItemToState & createBaseStudioStateFromPublicData imported from ./devStudioCloudCodec

async function cacheHydratedPartBlobs(
  parts: Array<DevImportedPartSpec | null | undefined>,
  versionTag: string
): Promise<void> {
  const now = new Date().toISOString();
  for (const part of parts) {
    if (!part || !part.id || !part.payloadData) continue;
    await putLocalAssetBlob({
      blobKey: `part:${part.id}`,
      format: part.format === 'obj' ? 'obj' : 'glb',
      payload: part.payloadData,
      byteSize: estimateValueByteSize(part.payloadData),
      versionTag,
      savedAt: now,
    });
  }
}

async function hydrateRemoteItemFromChunks(
  itemId: string,
  kind: ExtractedStudioItem['kind'],
  itemKey: string,
  rawData: Record<string, unknown>,
  versionTag: string,
  preloadedChunks?: Record<string, string>
): Promise<Record<string, unknown> | null> {
  if (kind === 'customBike' || kind === 'stockOverride') {
    const bike = rawData as unknown as DevCustomBikeSpec;
    const rawParts = bike.importedParts ?? [];
    const parts = await Promise.all(
      rawParts.map((p) => hydratePartFromChunks(itemId, p, preloadedChunks))
    );
    if (parts.some((p) => p === null)) return null;
    const cleanParts = parts.filter((p): p is DevImportedPartSpec => p !== null);
    await cacheHydratedPartBlobs(cleanParts, versionTag);
    return {
      ...bike,
      importedParts: cleanParts,
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'customWheelset') {
    const ws = rawData as unknown as DevCustomWheelsetSpec;
    const front = ws.frontWheelPart
      ? await hydratePartFromChunks(itemId, ws.frontWheelPart, preloadedChunks)
      : null;
    const rear = ws.rearWheelPart
      ? await hydratePartFromChunks(itemId, ws.rearWheelPart, preloadedChunks)
      : null;
    if ((ws.frontWheelPart && !front) || (ws.rearWheelPart && !rear)) return null;
    await cacheHydratedPartBlobs([front, rear], versionTag);
    return {
      ...ws,
      frontWheelPart: front,
      rearWheelPart: rear,
    } as unknown as Record<string, unknown>;
  }
  if (kind === 'customPart') {
    const partSpec = rawData as unknown as DevCustomPartSpec;
    const hydratedPart = await hydratePartFromChunks(itemId, partSpec.part, preloadedChunks);
    if (!hydratedPart) return null;
    await cacheHydratedPartBlobs([hydratedPart], versionTag);
    return {
      ...partSpec,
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
      payloadData = await reassembleChunkedPayload(
        itemId,
        typeof hdri.__partIndex === 'number' ? hdri.__partIndex : 0,
        hdri.__chunkCount,
        preloadedChunks
      );
      if (!payloadData) return null;
    }
    const { __partIndex: _pi, __chunkCount: _cc, ...cleanHdri } = hdri;
    if (payloadData) {
      await putLocalAssetBlob({
        blobKey: `hdri:${itemKey}`,
        format: 'text',
        payload: payloadData,
        byteSize: estimateValueByteSize(payloadData),
        versionTag,
        savedAt: new Date().toISOString(),
      }).catch(() => {});
    }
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
      artPath = await reassembleChunkedPayload(
        itemId,
        typeof art.__partIndex === 'number' ? art.__partIndex : 0,
        art.__chunkCount,
        preloadedChunks
      );
      if (!artPath) return null;
    }
    const { __partIndex: _pi, __chunkCount: _cc, ...cleanArt } = art;
    if (artPath) {
      await putLocalAssetBlob({
        blobKey: `artwork:${itemKey}`,
        format: 'text',
        payload: artPath,
        byteSize: estimateValueByteSize(artPath),
        versionTag,
        savedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    return {
      ...cleanArt,
      path: artPath,
    } as unknown as Record<string, unknown>;
  }
  void itemKey;
  return null;
}

/**
 * Instant offline-first boot from the phone/browser's local IndexedDB cache.
 * Costs 0 Firestore reads and 0 network bandwidth.
 */
export async function hydrateDevStudioFromLocalCache(viewerIsDev = false): Promise<{
  studioState: DevStudioState;
  publicState: DevPublicState;
  clientUpdatedAt: string;
} | null> {
  const manifest = await getLocalManifest();
  if (!manifest) return null;
  const localItems = await getAllLocalItems();
  const state = createBaseStudioStateFromPublicData({
    ...manifest.publicConfig,
    clientUpdatedAt: manifest.clientUpdatedAt,
    catalogItemIds: manifest.catalogItemIds,
  });
  for (const item of localItems) {
    applyHydratedItemToState(state, item.kind, item.itemKey, item.data);
  }
  return {
    studioState: state,
    publicState: toPublicDevState(state, viewerIsDev),
    clientUpdatedAt: manifest.clientUpdatedAt,
  };
}

async function hydrateStudioStateFromPublicDoc(
  publicData: Record<string, unknown>,
  options: { forceRefresh?: boolean; deferCompleteEmit?: boolean } = {}
): Promise<DevStudioState> {
  await requestPersistentLocalStorage();
  const state = createBaseStudioStateFromPublicData(publicData);
  const remoteClientUpdatedAt =
    typeof publicData.clientUpdatedAt === 'string' ? publicData.clientUpdatedAt : state.updatedAt;
  const catalogIds = Array.isArray(publicData.catalogItemIds)
    ? (publicData.catalogItemIds as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 250)
    : [];

  const [localManifest, allLocalItems] = await Promise.all([
    getLocalManifest(),
    getAllLocalItems(),
  ]);
  const localById = new Map(allLocalItems.map((it) => [it.itemId, it]));
  const plan = planIncrementalCatalogSync({
    localManifest,
    localItemIds: allLocalItems.map((it) => it.itemId),
    remoteClientUpdatedAt,
    remoteCatalogItemIds: catalogIds,
    forceRefresh: options.forceRefresh,
  });

  // Fast path: manifest timestamp & catalog match what is already downloaded on this phone.
  // 0 devStudioItems reads, 0 devStudioChunks reads!
  if (plan.unchangedManifest) {
    for (const itemId of catalogIds) {
      const cached = localById.get(itemId);
      if (cached) {
        applyHydratedItemToState(state, cached.kind, cached.itemKey, cached.data);
      }
    }
    if (!options.deferCompleteEmit) {
      emitLocalAssetSyncProgress({
        stage: 'up-to-date',
        totalItems: catalogIds.length,
        completedItems: catalogIds.length,
        downloadedItems: 0,
        skippedCachedItems: catalogIds.length,
        downloadedBytes: 0,
        activeLabel: '',
        message:
          catalogIds.length > 0
            ? `${catalogIds.length} cloud item${catalogIds.length === 1 ? '' : 's'} ready locally`
            : 'No cloud items published yet',
      });
    }
    return state;
  }

  // Prune any deleted items from local device storage
  for (const staleId of plan.itemsToPrune) {
    await deleteLocalItem(staleId);
    localById.delete(staleId);
  }

  let completedItems = 0;
  let downloadedItems = 0;
  let skippedCachedItems = 0;
  let downloadedBytes = 0;
  let hadIncompleteItem = false;

  if (catalogIds.length > 0) {
    emitLocalAssetSyncProgress({
      stage: 'checking',
      totalItems: catalogIds.length,
      completedItems: 0,
      downloadedItems: 0,
      skippedCachedItems: 0,
      downloadedBytes: 0,
      activeLabel: '',
      message: `Checking ${catalogIds.length} cloud bike & mesh item${catalogIds.length === 1 ? '' : 's'}…`,
    });
  }

  // Single-trip hydrated fetches (SQL when configured, otherwise Firestore devStudioItems + devStudioChunks)
  const itemConcurrency = cloudSqlKnownDisabled ? 2 : 3;
  await runWithConcurrency(catalogIds, itemConcurrency, async (itemId) => {
    const itemPath = `/api/cloud/dev-studio/items/${encodeURIComponent(itemId)}/hydrated`;
    let itemSnap: {
      exists: boolean;
      data: Record<string, unknown> | null;
      chunks: Record<string, string>;
    };
    if (cloudSqlKnownDisabled && db) {
      const fsItemPath = `devStudioItems/${itemId}`;
      try {
        const fsSnap = await getDoc(doc(db, 'devStudioItems', itemId));
        itemSnap = fsSnap.exists()
          ? { exists: true, data: fsSnap.data() as Record<string, unknown>, chunks: {} }
          : { exists: false, data: null, chunks: {} };
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.GET, fsItemPath);
      }
    } else {
      try {
        itemSnap = await cloudGetHydratedItemJson(itemId);
      } catch (error) {
        if (error instanceof CloudSqlUnavailableError && db) {
          const fsItemPath = `devStudioItems/${itemId}`;
          try {
            const fsSnap = await getDoc(doc(db, 'devStudioItems', itemId));
            itemSnap = fsSnap.exists()
              ? { exists: true, data: fsSnap.data() as Record<string, unknown>, chunks: {} }
              : { exists: false, data: null, chunks: {} };
          } catch (fsErr) {
            handleFirestoreError(fsErr, OperationType.GET, fsItemPath);
          }
        } else {
          handleFirestoreError(error, OperationType.GET, itemPath);
        }
      }
    }
    if (!itemSnap.exists || !itemSnap.data) {
      hadIncompleteItem = true;
      completedItems++;
      return;
    }
    const itemDoc = itemSnap.data;
    if (itemDoc.deleted === true || !itemDoc.data || typeof itemDoc.data !== 'object') {
      await deleteLocalItem(itemId);
      completedItems++;
      return;
    }

    const kind = itemDoc.kind as ExtractedStudioItem['kind'];
    const itemKey = String(itemDoc.itemKey ?? itemId);
    const rawData = itemDoc.data as Record<string, unknown>;
    const chunkRefs = Array.isArray(itemDoc.chunkRefs)
      ? (itemDoc.chunkRefs as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const versionTag = computeItemVersionTag(
      typeof itemDoc.clientUpdatedAt === 'string' ? itemDoc.clientUpdatedAt : remoteClientUpdatedAt,
      chunkRefs,
      itemDoc.updatedAt
    );

    const label = describeStudioItemKind(kind, rawData);
    const cached = !options.forceRefresh ? (localById.get(itemId) ?? (await getLocalItem(itemId))) : null;

    // Item already saved locally at the exact matching version → skip reassembly & IndexedDB writes!
    if (cached && cached.versionTag === versionTag) {
      applyHydratedItemToState(state, cached.kind, cached.itemKey, cached.data);
      skippedCachedItems++;
      completedItems++;
      emitLocalAssetSyncProgress({
        stage: downloadedItems > 0 ? 'downloading' : 'checking',
        totalItems: catalogIds.length,
        completedItems,
        downloadedItems,
        skippedCachedItems,
        downloadedBytes,
        activeLabel: label,
        message: `Verified ${completedItems}/${catalogIds.length} local items…`,
      });
      return;
    }

    emitLocalAssetSyncProgress({
      stage: 'downloading',
      totalItems: catalogIds.length,
      completedItems,
      downloadedItems,
      skippedCachedItems,
      downloadedBytes,
      activeLabel: label,
      message: `Downloading ${label} to device (${completedItems + 1}/${catalogIds.length})…`,
    });

    const hydrated = await hydrateRemoteItemFromChunks(
      itemId,
      kind,
      itemKey,
      rawData,
      versionTag,
      itemSnap.chunks
    );
    if (hydrated) {
      const byteSize = estimateValueByteSize(hydrated);
      await putLocalItem({
        itemId,
        kind,
        itemKey,
        versionTag,
        data: hydrated,
        byteSize,
        updatedAt: remoteClientUpdatedAt,
      });
      applyHydratedItemToState(state, kind, itemKey, hydrated);
      downloadedItems++;
      downloadedBytes += byteSize;
    } else {
      hadIncompleteItem = true;
    }
    completedItems++;
    emitLocalAssetSyncProgress({
      stage: 'downloading',
      totalItems: catalogIds.length,
      completedItems,
      downloadedItems,
      skippedCachedItems,
      downloadedBytes,
      activeLabel: label,
      message: `Saved ${downloadedItems} new item${downloadedItems === 1 ? '' : 's'} to device…`,
    });
  });

  // Save updated manifest only after all catalog items hydrated cleanly
  if (!hadIncompleteItem) {
    const cleanPublicConfig = { ...publicData };
    delete cleanPublicConfig.createdAt;
    delete cleanPublicConfig.updatedAt;
    await putLocalManifest({
      key: 'cloud-public',
      clientUpdatedAt: remoteClientUpdatedAt,
      catalogItemIds: catalogIds,
      publicConfig: sanitizeFirestoreValue(cleanPublicConfig),
      savedAt: new Date().toISOString(),
    });
  }

  if (!options.deferCompleteEmit) {
    emitLocalAssetSyncProgress({
      stage: 'up-to-date',
      totalItems: catalogIds.length,
      completedItems: catalogIds.length,
      downloadedItems,
      skippedCachedItems,
      downloadedBytes,
      activeLabel: '',
      message:
        downloadedItems > 0
          ? `Downloaded ${downloadedItems} item${downloadedItems === 1 ? '' : 's'} locally for offline play`
          : catalogIds.length > 0
            ? `${catalogIds.length} cloud item${catalogIds.length === 1 ? '' : 's'} ready locally`
            : 'No cloud items published yet',
    });
  }

  return state;
}

export async function loadPublicDevStudioFromFirestore(
  viewerIsDev = false,
  options: { forceRefresh?: boolean; bypassCooldown?: boolean; deferCompleteEmit?: boolean } = {}
): Promise<{
  studioState: DevStudioState;
  publicState: DevPublicState;
  clientUpdatedAt: string;
} | null> {
  if (!isFirebaseConfigured()) return null;

  if (
    !options.forceRefresh &&
    !options.bypassCooldown &&
    cachedPublicStudioLoad &&
    Date.now() - cachedPublicStudioLoad.fetchedAt < PUBLIC_STUDIO_READ_TTL_MS
  ) {
    return {
      studioState: cachedPublicStudioLoad.studioState,
      publicState: toPublicDevState(cachedPublicStudioLoad.studioState, viewerIsDev),
      clientUpdatedAt: cachedPublicStudioLoad.clientUpdatedAt,
    };
  }

  if (!options.forceRefresh && inflightPublicStudioLoad) {
    const shared = await inflightPublicStudioLoad;
    if (!shared) return null;
    return {
      studioState: shared.studioState,
      publicState: toPublicDevState(shared.studioState, viewerIsDev),
      clientUpdatedAt: shared.clientUpdatedAt,
    };
  }

  const loadPromise = (async (): Promise<PublicStudioLoadPayload | null> => {
    const publicPath = '/api/cloud/dev-studio/public';
    let data: Record<string, unknown> | null = null;
    if (!cloudSqlKnownDisabled) {
      try {
        const snap = await cloudGetJson(publicPath, false);
        data = snap.exists && snap.data ? snap.data : null;
      } catch (error) {
        if (!(error instanceof CloudSqlUnavailableError)) {
          emitLocalAssetSyncProgress({
            stage: 'offline',
            totalItems: 0,
            completedItems: 0,
            downloadedItems: 0,
            skippedCachedItems: 0,
            downloadedBytes: 0,
            activeLabel: '',
            message: 'Using locally cached bike meshes (offline)',
          });
          handleFirestoreError(error, OperationType.GET, publicPath);
        }
      }
    }
    // Fallback / Firestore-primary read when Cloud SQL is unavailable or row does not exist yet
    if (!data && db && !isFirestoreCircuitOpen()) {
      try {
        const fsSnap = await getDoc(doc(db, 'devStudio', 'public'));
        if (fsSnap.exists()) {
          const fsData = fsSnap.data() as Record<string, unknown>;
          data = cloudSqlKnownDisabled
            ? fsData
            : { ...fsData, catalogItemIds: [] };
        }
      } catch (fsErr) {
        tripFirestoreCircuitBreaker(fsErr);
        if (cloudSqlKnownDisabled) {
          emitLocalAssetSyncProgress({
            stage: 'offline',
            totalItems: 0,
            completedItems: 0,
            downloadedItems: 0,
            skippedCachedItems: 0,
            downloadedBytes: 0,
            activeLabel: '',
            message: 'Using locally cached bike meshes (offline)',
          });
          handleFirestoreError(fsErr, OperationType.GET, 'devStudio/public');
        }
      }
    }
    if (!data) return null;
    const studioState = await hydrateStudioStateFromPublicDoc(data, options);
    const clientUpdatedAt =
      typeof data.clientUpdatedAt === 'string' ? data.clientUpdatedAt : studioState.updatedAt;
    const loaded: PublicStudioLoadPayload = { studioState, clientUpdatedAt };
    cachedPublicStudioLoad = { ...loaded, fetchedAt: Date.now() };
    return loaded;
  })();

  if (!options.forceRefresh) {
    inflightPublicStudioLoad = loadPromise;
  }

  try {
    const res = await loadPromise;
    if (!res) return null;
    return {
      studioState: res.studioState,
      publicState: toPublicDevState(res.studioState, viewerIsDev),
      clientUpdatedAt: res.clientUpdatedAt,
    };
  } finally {
    if (inflightPublicStudioLoad === loadPromise) {
      inflightPublicStudioLoad = null;
    }
  }
}

export async function loadFullDevStudioBackupFromFirestore(user: CloudUser): Promise<{
  studioState: DevStudioState;
  publicState: DevPublicState;
  accounts: AccountBackupPayload[];
  clientUpdatedAt: string;
} | null> {
  if (!isFirebaseConfigured() || !isCloudAdminUser(user)) return null;
  const publicRes = await loadPublicDevStudioFromFirestore(true);
  const studioState = publicRes?.studioState ?? createDefaultDevStudioState();
  const publicState = publicRes?.publicState ?? toPublicDevState(studioState, true);
  let accounts: AccountBackupPayload[] = [];

  const backupPath = '/api/cloud/dev-studio/backups/accounts';
  if (!cloudSqlKnownDisabled) {
    try {
      const backupSnap = await cloudGetJson(backupPath, true);
      if (backupSnap.exists && backupSnap.data && Array.isArray(backupSnap.data.accounts)) {
        accounts = backupSnap.data.accounts as AccountBackupPayload[];
      }
    } catch (error) {
      if (!(error instanceof CloudSqlUnavailableError)) {
        handleFirestoreError(error, OperationType.GET, backupPath);
      }
    }
  }

  // Fallback recovery from Firestore if Cloud SQL is unavailable or empty
  if (accounts.length === 0 && db && !isFirestoreCircuitOpen()) {
    try {
      const fsBackup = await getDoc(doc(db, 'devStudioBackups', 'accounts'));
      if (fsBackup.exists()) {
        const fsData = fsBackup.data();
        if (Array.isArray(fsData?.accounts) && fsData.accounts.length > 0) {
          accounts = fsData.accounts as AccountBackupPayload[];
          if (!cloudSqlKnownDisabled) {
            void cloudPutJson(backupPath, {
              accounts: sanitizeFirestoreValue(accounts.slice(0, 1000)),
              clientUpdatedAt:
                typeof fsData.clientUpdatedAt === 'string'
                  ? fsData.clientUpdatedAt
                  : new Date().toISOString(),
            }).catch(() => {});
          }
        }
      }
    } catch (fsErr) {
      tripFirestoreCircuitBreaker(fsErr);
      if (cloudSqlKnownDisabled) {
        handleFirestoreError(fsErr, OperationType.GET, 'devStudioBackups/accounts');
      }
    }
  }

  if (!publicRes && accounts.length === 0) return null;
  studioState.accounts = accounts;
  return {
    studioState,
    publicState,
    accounts,
    clientUpdatedAt: publicRes?.clientUpdatedAt ?? studioState.updatedAt,
  };
}

function normalizePlayerSaveRecord(d: Record<string, unknown>): PlayerCloudSavePayload | null {
  if (!d.progression || !d.bikeConfig || !d.settings) return null;
  return {
    bestScore: typeof d.bestScore === 'number' ? d.bestScore : 0,
    progression: d.progression as PlayerProgression,
    bikeConfig: d.bikeConfig as BikeConfig,
    categoryBuilds: d.categoryBuilds as CategoryBikeBuilds,
    savedBuilds: Array.isArray(d.savedBuilds) ? (d.savedBuilds as SavedBikeBuild[]) : [],
    customFrames: Array.isArray(d.customFrames) ? (d.customFrames as CustomFrameDesign[]) : [],
    customHandlebars: Array.isArray(d.customHandlebars)
      ? (d.customHandlebars as CustomHandlebarDesign[])
      : [],
    settings: d.settings as GameSettings,
    linkedUsername: typeof d.linkedUsername === 'string' ? d.linkedUsername : '',
    linkedBetaCode: typeof d.linkedBetaCode === 'string' ? d.linkedBetaCode : '',
    ...(d.accountBackup && typeof d.accountBackup === 'object'
      ? { accountBackup: d.accountBackup as AccountBackupPayload }
      : {}),
    clientUpdatedAt:
      typeof d.clientUpdatedAt === 'string' && d.clientUpdatedAt
        ? d.clientUpdatedAt
        : new Date().toISOString(),
  };
}

export async function loadPlayerSaveFromFirestore(uid: string): Promise<PlayerCloudSavePayload | null> {
  if (!isFirebaseConfigured() || !uid) return null;
  const savePath = '/api/cloud/player-save';
  let sqlResult: PlayerCloudSavePayload | null = null;
  if (!cloudSqlKnownDisabled) {
    try {
      const snap = await cloudGetJson(savePath, true);
      if (snap.exists && snap.data) {
        sqlResult = normalizePlayerSaveRecord(snap.data);
      }
    } catch (error) {
      if (!(error instanceof CloudSqlUnavailableError)) {
        handleFirestoreError(error, OperationType.GET, savePath);
      }
    }
  }

  // Primary Firestore lookup when Cloud SQL is unavailable, or secondary merge when SQL is active
  let fsResult: PlayerCloudSavePayload | null = null;
  if (db && !isFirestoreCircuitOpen()) {
    try {
      const fsSnap = await getDoc(doc(db, 'playerSaves', uid));
      if (fsSnap.exists()) {
        knownCreatedPlayerSaves.add(uid);
        fsResult = normalizePlayerSaveRecord(fsSnap.data() as Record<string, unknown>);
      }
    } catch (fsErr) {
      tripFirestoreCircuitBreaker(fsErr);
      if (cloudSqlKnownDisabled) {
        handleFirestoreError(fsErr, OperationType.GET, `playerSaves/${uid}`);
      }
    }
  }

  let result: PlayerCloudSavePayload | null = null;
  if (sqlResult && fsResult) {
    const sqlTs = Date.parse(sqlResult.clientUpdatedAt || '') || 0;
    const fsTs = Date.parse(fsResult.clientUpdatedAt || '') || 0;
    result = sqlTs === fsTs ? sqlResult : mergePlayerSaveData(sqlResult, fsResult);
  } else if (sqlResult) {
    result = sqlResult;
  } else if (fsResult) {
    result = fsResult;
    // Automatically migrate recovered Firestore save into Cloud SQL when SQL is enabled
    if (!cloudSqlKnownDisabled) {
      const cleanMigrated = buildPlayerSaveCleanBody(fsResult);
      void cloudPutJson(savePath, {
        ...cleanMigrated,
        clientUpdatedAt: fsResult.clientUpdatedAt,
      }).catch(() => {});
    }
  }

  if (!result) return null;
  const cleanRemote = buildPlayerSaveCleanBody(result);
  lastSavedPlayerSaveFieldsByUid.set(uid, hashPlayerSaveFields(cleanRemote));
  lastSavedPlayerSaveHash = quickHashString(canonicalJsonStringify(cleanRemote));
  void savePlayerSaveToLocalCache(uid, result);
  return result;
}

export function mergePlayerSaveData(
  local: PlayerCloudSavePayload,
  remote: PlayerCloudSavePayload
): PlayerCloudSavePayload {
  const localTs = Date.parse(local.clientUpdatedAt || '') || 0;
  const remoteTs = Date.parse(remote.clientUpdatedAt || '') || 0;
  const localIsFreshDefault =
    localTs <= 0 ||
    (local.bestScore === 0 &&
      local.progression.rankPoints === 0 &&
      local.progression.ownedItems.length === 0 &&
      local.savedBuilds.length <= 2);
  const preferRemotePrefs = localIsFreshDefault || remoteTs > localTs;

  const mergedProgression = mergePlayerProgressionData(local.progression, remote.progression);
  const mergedBestScore = Math.max(local.bestScore || 0, remote.bestScore || 0);

  const buildMap = new Map<string, SavedBikeBuild>();
  for (const b of [...local.savedBuilds, ...remote.savedBuilds]) {
    const prev = buildMap.get(b.id);
    if (!prev || (b.updatedAt || 0) > (prev.updatedAt || 0)) {
      buildMap.set(b.id, b);
    }
  }
  const mergedSavedBuilds = Array.from(buildMap.values()).slice(0, 60);

  const frameMap = new Map<string, CustomFrameDesign>();
  for (const f of [...local.customFrames, ...remote.customFrames]) {
    const prev = frameMap.get(f.id);
    if (!prev || (f.updatedAt || 0) >= (prev.updatedAt || 0)) {
      frameMap.set(f.id, f);
    }
  }
  const mergedCustomFrames = Array.from(frameMap.values()).slice(0, 40);

  const barMap = new Map<string, CustomHandlebarDesign>();
  for (const h of [...local.customHandlebars, ...remote.customHandlebars]) {
    const prev = barMap.get(h.id);
    if (!prev || (h.updatedAt || 0) >= (prev.updatedAt || 0)) {
      barMap.set(h.id, h);
    }
  }
  const mergedCustomHandlebars = Array.from(barMap.values()).slice(0, 40);

  const chosenBike = preferRemotePrefs ? remote.bikeConfig : local.bikeConfig;
  const chosenCat = preferRemotePrefs ? remote.categoryBuilds : local.categoryBuilds;
  const chosenSettings = preferRemotePrefs
    ? { ...local.settings, ...remote.settings }
    : { ...remote.settings, ...local.settings };

  return {
    bestScore: mergedBestScore,
    progression: mergedProgression,
    bikeConfig: chosenBike,
    categoryBuilds: chosenCat,
    savedBuilds: mergedSavedBuilds,
    customFrames: mergedCustomFrames,
    customHandlebars: mergedCustomHandlebars,
    settings: chosenSettings,
    linkedUsername: local.linkedUsername || remote.linkedUsername,
    linkedBetaCode: local.linkedBetaCode || remote.linkedBetaCode,
    accountBackup: local.accountBackup ?? remote.accountBackup,
    clientUpdatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
  };
}

async function writePlayerSaveDirectToFirestore(
  user: CloudUser,
  cleanBody: Record<string, unknown>,
  changedFields: Record<string, unknown>,
  clientUpdatedAt: string,
  rethrowOnFailure: boolean
): Promise<boolean> {
  if (!db || isFirestoreCircuitOpen() || !user.uid || user.emailVerified === false) return false;
  const fsPath = `playerSaves/${user.uid}`;
  const ref = doc(db, 'playerSaves', user.uid);
  let docExists = knownCreatedPlayerSaves.has(user.uid);
  try {
    if (!docExists) {
      const snap = await getDoc(ref);
      docExists = snap.exists();
      if (docExists) knownCreatedPlayerSaves.add(user.uid);
    }
    if (docExists) {
      const patch = Object.keys(changedFields).length > 0 ? changedFields : cleanBody;
      await updateDoc(ref, {
        ...patch,
        clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: user.uid,
        ...cleanBody,
        clientUpdatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownCreatedPlayerSaves.add(user.uid);
    }
    return true;
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    if (rethrowOnFailure) {
      handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, fsPath);
    }
    return false;
  }
}

export async function savePlayerSaveToFirestore(
  user: CloudUser,
  save: PlayerCloudSavePayload,
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (user?.uid) {
    void savePlayerSaveToLocalCache(user.uid, save);
  }
  if (!isFirebaseConfigured() || !user?.uid) {
    if (user?.uid) savePendingPlayerCloudSave(user.uid, save, 'offline-or-disabled');
    return false;
  }

  const cleanBody = buildPlayerSaveCleanBody(save);
  const payloadHash = quickHashString(canonicalJsonStringify(cleanBody));
  if (!options.force && payloadHash === lastSavedPlayerSaveHash) {
    clearPendingPlayerCloudSave(user.uid);
    return false;
  }

  const prevHashes = options.force ? undefined : lastSavedPlayerSaveFieldsByUid.get(user.uid);
  const { changedFields, changedKeys, nextFieldHashes } = diffPlayerSaveFields(
    prevHashes,
    cleanBody
  );
  if (!options.force && changedKeys.length === 0) {
    lastSavedPlayerSaveHash = payloadHash;
    clearPendingPlayerCloudSave(user.uid);
    return false;
  }

  const savePath = '/api/cloud/player-save';
  const clientUpdatedAt = (save.clientUpdatedAt || new Date().toISOString()).slice(0, 64);
  const payloadToSend = options.force || !prevHashes ? cleanBody : changedFields;

  if (!cloudSqlKnownDisabled) {
    try {
      await cloudPutJson(savePath, {
        ...payloadToSend,
        clientUpdatedAt,
      });
      lastSavedPlayerSaveFieldsByUid.set(user.uid, nextFieldHashes);
      lastSavedPlayerSaveHash = payloadHash;
      clearPendingPlayerCloudSave(user.uid);
      void writePlayerSaveDirectToFirestore(user, cleanBody, payloadToSend, clientUpdatedAt, false);
      return true;
    } catch (error) {
      if (!(error instanceof CloudSqlUnavailableError)) {
        savePendingPlayerCloudSave(
          user.uid,
          save,
          error instanceof Error ? error.message : 'write-failed'
        );
        handleFirestoreError(error, OperationType.WRITE, savePath);
      }
    }
  }

  try {
    const written = await writePlayerSaveDirectToFirestore(
      user,
      cleanBody,
      payloadToSend,
      clientUpdatedAt,
      true
    );
    if (written) {
      lastSavedPlayerSaveFieldsByUid.set(user.uid, nextFieldHashes);
      lastSavedPlayerSaveHash = payloadHash;
      clearPendingPlayerCloudSave(user.uid);
    }
    return written;
  } catch (error) {
    savePendingPlayerCloudSave(
      user.uid,
      save,
      error instanceof Error ? error.message : 'write-failed'
    );
    throw error;
  }
}

async function mirrorLeaderboardToFirestore(
  user: CloudUser,
  entryBody: Record<string, unknown>,
  rethrowOnFailure = false
): Promise<void> {
  if (!db || isFirestoreCircuitOpen() || !user.uid || user.emailVerified === false) return;
  const lbFsPath = `leaderboard/${user.uid}`;
  const ref = doc(db, 'leaderboard', user.uid);
  let docExists = knownCreatedLeaderboards.has(user.uid);
  try {
    if (!docExists) {
      const snap = await getDoc(ref);
      docExists = snap.exists();
      if (docExists) knownCreatedLeaderboards.add(user.uid);
    }
    if (docExists) {
      await updateDoc(ref, {
        ...entryBody,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: user.uid,
        ...entryBody,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownCreatedLeaderboards.add(user.uid);
    }
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    if (rethrowOnFailure) {
      handleFirestoreError(error, docExists ? OperationType.UPDATE : OperationType.CREATE, lbFsPath);
    }
  }
}

export async function syncLeaderboardEntryToFirestore(
  user: CloudUser,
  account: PlayerAccountPublic
): Promise<void> {
  if (!isFirebaseConfigured() || !user?.uid || !account) return;

  const entryBody = {
    username: (account.username || 'rider').slice(0, 32),
    betaSlot: Math.max(0, Math.round(Number(account.betaSlot) || 0)),
    rankName: getRankTier(account.progression?.rankPoints ?? 0).name.slice(0, 48),
    rankPoints: Math.max(0, Math.round(Number(account.progression?.rankPoints) || 0)),
    dsRaces: Math.max(0, Math.round(Number(account.progression?.dsRaces) || 0)),
    dsWins: Math.max(0, Math.round(Number(account.progression?.dsWins) || 0)),
    dsLosses: Math.max(0, Math.round(Number(account.progression?.dsLosses) || 0)),
    dsBestTimeSec: Number(account.progression?.dsBestTimeSec) || 0,
    isPublic: !account.banned,
  };

  const sig = JSON.stringify(entryBody);
  if (sig === lastSavedLeaderboardSig) return;

  const lbPath = '/api/cloud/leaderboard';
  if (!cloudSqlKnownDisabled) {
    try {
      await cloudPutJson(lbPath, entryBody);
      lastSavedLeaderboardSig = sig;
      void mirrorLeaderboardToFirestore(user, entryBody, false);
      return;
    } catch (error) {
      if (!(error instanceof CloudSqlUnavailableError)) {
        handleFirestoreError(error, OperationType.WRITE, lbPath);
      }
    }
  }

  await mirrorLeaderboardToFirestore(user, entryBody, true);
  lastSavedLeaderboardSig = sig;
}

export type SettingsOpenTab = 'camera' | 'graphics' | 'world' | 'controls' | 'assists' | 'storage';

export function shouldRequireManualSyncOnStart(isAutostart: boolean): boolean {
  return !isAutostart;
}

export function shouldRunPersistingSyncOnGameplayExit(): boolean {
  return false;
}

export function shouldShowStartupSyncOverlay(
  startupReady: boolean,
  requiresAccountGate: boolean,
  needsInitialSync: boolean,
  isAutostart: boolean
): boolean {
  return startupReady && !requiresAccountGate && needsInitialSync && !isAutostart;
}

export function shouldRequireSyncAfterDevUpdate(params: {
  devOnly?: boolean;
  isAutostart: boolean;
  requireSyncAfterUpdate?: boolean;
}): boolean {
  return Boolean(params.requireSyncAfterUpdate) && !params.devOnly && !params.isAutostart;
}



