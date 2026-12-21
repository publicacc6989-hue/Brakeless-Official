/**
 * Persistent local device cache (IndexedDB) for cloud-uploaded bikes, wheelsets,
 * parts, GLB/OBJ meshes, HDRIs, and artworks.
 *
 * Designed so 500+ concurrent players download each cloud mesh ONCE onto their
 * phone/browser instead of hammering Firestore chunks or the server on every load.
 */

import type { DevImportedPartSpec, DevPublicState } from './devStudioTypes.ts';

export interface LocalManifestRecord {
  key: 'cloud-public';
  clientUpdatedAt: string;
  catalogItemIds: string[];
  publicConfig: Record<string, unknown>;
  savedAt: string;
}

export interface LocalCachedItemRecord {
  itemId: string;
  kind: string;
  itemKey: string;
  versionTag: string;
  data: Record<string, unknown>;
  byteSize: number;
  updatedAt: string;
}

export interface LocalCachedBlobRecord {
  blobKey: string;
  format: 'glb' | 'obj' | 'text' | 'binary';
  payload: ArrayBuffer | string;
  byteSize: number;
  versionTag: string;
  savedAt: string;
}

export interface LocalAssetCacheStats {
  itemCount: number;
  blobCount: number;
  totalBytes: number;
  lastSyncedAt: string | null;
  manifestUpdatedAt: string | null;
  persistentGranted: boolean | null;
}

export type LocalAssetSyncStage =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'up-to-date'
  | 'offline'
  | 'error';

export interface LocalAssetSyncProgress {
  stage: LocalAssetSyncStage;
  totalItems: number;
  completedItems: number;
  downloadedItems: number;
  skippedCachedItems: number;
  downloadedBytes: number;
  activeLabel: string;
  message: string;
}

export interface LocalAssetStorageAdapter {
  getManifest(): Promise<LocalManifestRecord | null>;
  putManifest(record: LocalManifestRecord): Promise<void>;
  getItem(itemId: string): Promise<LocalCachedItemRecord | null>;
  getAllItems(): Promise<LocalCachedItemRecord[]>;
  putItem(record: LocalCachedItemRecord): Promise<void>;
  deleteItem(itemId: string): Promise<void>;
  getBlob(blobKey: string): Promise<LocalCachedBlobRecord | null>;
  getAllBlobs(): Promise<LocalCachedBlobRecord[]>;
  putBlob(record: LocalCachedBlobRecord): Promise<void>;
  deleteBlob(blobKey: string): Promise<void>;
  clearAll(): Promise<void>;
}

const DB_NAME = 'brakeless-local-assets-v1';
const DB_VERSION = 1;
const STORE_MANIFEST = 'manifest';
const STORE_ITEMS = 'items';
const STORE_BLOBS = 'blobs';

const IDLE_PROGRESS: LocalAssetSyncProgress = {
  stage: 'idle',
  totalItems: 0,
  completedItems: 0,
  downloadedItems: 0,
  skippedCachedItems: 0,
  downloadedBytes: 0,
  activeLabel: '',
  message: '',
};

let currentProgress: LocalAssetSyncProgress = { ...IDLE_PROGRESS };
const progressListeners = new Set<(p: LocalAssetSyncProgress) => void>();
let persistentGrantedCache: boolean | null = null;
let customAdapter: LocalAssetStorageAdapter | null = null;
let dbPromise: Promise<IDBDatabase | null> | null = null;

export function getLocalAssetSyncProgress(): LocalAssetSyncProgress {
  return currentProgress;
}

export function emitLocalAssetSyncProgress(next: LocalAssetSyncProgress): void {
  currentProgress = { ...next };
  for (const listener of progressListeners) {
    try {
      listener(currentProgress);
    } catch {
      // ignore listener errors
    }
  }
}

export function onLocalAssetSyncProgress(
  listener: (p: LocalAssetSyncProgress) => void
): () => void {
  progressListeners.add(listener);
  listener(currentProgress);
  return () => {
    progressListeners.delete(listener);
  };
}

export function estimateValueByteSize(val: unknown): number {
  if (val == null) return 0;
  if (val instanceof ArrayBuffer) return val.byteLength;
  if (ArrayBuffer.isView(val)) return val.byteLength;
  if (typeof val === 'string') return val.length * 2;
  try {
    return JSON.stringify(val).length;
  } catch {
    return 0;
  }
}

export function formatLocalBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function computeItemVersionTag(
  clientUpdatedAt: string | undefined,
  chunkRefs: string[] | undefined,
  firestoreUpdatedAt?: unknown
): string {
  let serverStamp = '';
  if (firestoreUpdatedAt && typeof firestoreUpdatedAt === 'object') {
    const rec = firestoreUpdatedAt as { seconds?: number; nanoseconds?: number; toMillis?: () => number };
    if (typeof rec.toMillis === 'function') {
      try {
        serverStamp = String(rec.toMillis());
      } catch {
        serverStamp = '';
      }
    } else if (typeof rec.seconds === 'number') {
      serverStamp = `${rec.seconds}.${rec.nanoseconds ?? 0}`;
    }
  } else if (typeof firestoreUpdatedAt === 'string') {
    serverStamp = firestoreUpdatedAt;
  }
  const refsKey = Array.isArray(chunkRefs) ? chunkRefs.join(',') : '';
  return `${clientUpdatedAt ?? ''}|${serverStamp}|${refsKey}`;
}

export function createMemoryLocalAssetAdapter(): LocalAssetStorageAdapter {
  let manifest: LocalManifestRecord | null = null;
  const items = new Map<string, LocalCachedItemRecord>();
  const blobs = new Map<string, LocalCachedBlobRecord>();

  return {
    async getManifest() {
      return manifest;
    },
    async putManifest(record) {
      manifest = { ...record };
    },
    async getItem(itemId) {
      return items.get(itemId) ?? null;
    },
    async getAllItems() {
      return Array.from(items.values());
    },
    async putItem(record) {
      items.set(record.itemId, { ...record });
    },
    async deleteItem(itemId) {
      items.delete(itemId);
    },
    async getBlob(blobKey) {
      return blobs.get(blobKey) ?? null;
    },
    async getAllBlobs() {
      return Array.from(blobs.values());
    },
    async putBlob(record) {
      blobs.set(record.blobKey, { ...record });
    },
    async deleteBlob(blobKey) {
      blobs.delete(blobKey);
    },
    async clearAll() {
      manifest = null;
      items.clear();
      blobs.clear();
    },
  };
}

const fallbackMemoryAdapter = createMemoryLocalAssetAdapter();

export function setLocalAssetStorageAdapterForTest(
  adapter: LocalAssetStorageAdapter | null
): void {
  customAdapter = adapter;
}

function openIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MANIFEST)) {
          db.createObjectStore(STORE_MANIFEST, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_ITEMS)) {
          db.createObjectStore(STORE_ITEMS, { keyPath: 'itemId' });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS, { keyPath: 'blobKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  return openIndexedDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).get(key);
          req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openIndexedDb().then(
    (db) =>
      new Promise<T[]>((resolve) => {
        if (!db) {
          resolve([]);
          return;
        }
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAll();
          req.onsuccess = () => resolve((req.result as T[]) ?? []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      })
  );
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openIndexedDb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put(value);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      })
  );
}

function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  return openIndexedDb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      })
  );
}

function idbClearAll(): Promise<void> {
  return openIndexedDb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction([STORE_MANIFEST, STORE_ITEMS, STORE_BLOBS], 'readwrite');
          tx.objectStore(STORE_MANIFEST).clear();
          tx.objectStore(STORE_ITEMS).clear();
          tx.objectStore(STORE_BLOBS).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      })
  );
}

const indexedDbAdapter: LocalAssetStorageAdapter = {
  getManifest: () => idbGet<LocalManifestRecord>(STORE_MANIFEST, 'cloud-public'),
  putManifest: (record) => idbPut(STORE_MANIFEST, record),
  getItem: (itemId) => idbGet<LocalCachedItemRecord>(STORE_ITEMS, itemId),
  getAllItems: () => idbGetAll<LocalCachedItemRecord>(STORE_ITEMS),
  putItem: (record) => idbPut(STORE_ITEMS, record),
  deleteItem: (itemId) => idbDelete(STORE_ITEMS, itemId),
  getBlob: (blobKey) => idbGet<LocalCachedBlobRecord>(STORE_BLOBS, blobKey),
  getAllBlobs: () => idbGetAll<LocalCachedBlobRecord>(STORE_BLOBS),
  putBlob: (record) => idbPut(STORE_BLOBS, record),
  deleteBlob: (blobKey) => idbDelete(STORE_BLOBS, blobKey),
  clearAll: () => idbClearAll(),
};

function getAdapter(): LocalAssetStorageAdapter {
  if (customAdapter) return customAdapter;
  if (typeof indexedDB !== 'undefined') return indexedDbAdapter;
  return fallbackMemoryAdapter;
}

/**
 * Best-effort request for persistent storage so mobile browsers (iOS/Android)
 * keep downloaded bike GLBs/meshes instead of evicting them under low disk pressure.
 */
export async function requestPersistentLocalStorage(): Promise<boolean> {
  if (persistentGrantedCache !== null) return persistentGrantedCache;
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    const already = await navigator.storage.persisted?.();
    if (already) {
      persistentGrantedCache = true;
      return true;
    }
    const granted = await navigator.storage.persist();
    persistentGrantedCache = Boolean(granted);
    return persistentGrantedCache;
  } catch {
    return false;
  }
}

export function getLocalManifest(): Promise<LocalManifestRecord | null> {
  return getAdapter().getManifest();
}

export function putLocalManifest(record: LocalManifestRecord): Promise<void> {
  return getAdapter().putManifest(record);
}

export function getLocalItem(itemId: string): Promise<LocalCachedItemRecord | null> {
  return getAdapter().getItem(itemId);
}

export function getAllLocalItems(): Promise<LocalCachedItemRecord[]> {
  return getAdapter().getAllItems();
}

export function putLocalItem(record: LocalCachedItemRecord): Promise<void> {
  return getAdapter().putItem(record);
}

export function deleteLocalItem(itemId: string): Promise<void> {
  return getAdapter().deleteItem(itemId);
}

export function getLocalAssetBlob(blobKey: string): Promise<LocalCachedBlobRecord | null> {
  return getAdapter().getBlob(blobKey);
}

export function putLocalAssetBlob(record: LocalCachedBlobRecord): Promise<void> {
  return getAdapter().putBlob(record);
}

export async function clearLocalAssetCache(): Promise<void> {
  await getAdapter().clearAll();
  emitLocalAssetSyncProgress({ ...IDLE_PROGRESS });
}

export async function getLocalAssetCacheStats(): Promise<LocalAssetCacheStats> {
  const adapter = getAdapter();
  const [manifest, items, blobs] = await Promise.all([
    adapter.getManifest(),
    adapter.getAllItems(),
    adapter.getAllBlobs(),
  ]);
  let totalBytes = 0;
  for (const item of items) {
    totalBytes += Math.max(0, Number(item.byteSize) || 0);
  }
  for (const blob of blobs) {
    totalBytes += Math.max(0, Number(blob.byteSize) || 0);
  }
  return {
    itemCount: items.length,
    blobCount: blobs.length,
    totalBytes,
    lastSyncedAt: manifest?.savedAt ?? null,
    manifestUpdatedAt: manifest?.clientUpdatedAt ?? null,
    persistentGranted: persistentGrantedCache,
  };
}

export interface IncrementalCatalogSyncPlan {
  unchangedManifest: boolean;
  itemsToKeepLocal: string[];
  itemsToPrune: string[];
}

/**
 * Pure planning helper deciding whether the device can skip all Firestore item/chunk
 * reads or which local items must be pruned after a cloud catalog update.
 */
export function planIncrementalCatalogSync(params: {
  localManifest: LocalManifestRecord | null;
  localItemIds: string[];
  remoteClientUpdatedAt: string;
  remoteCatalogItemIds: string[];
  forceRefresh?: boolean;
}): IncrementalCatalogSyncPlan {
  const remoteSet = new Set(params.remoteCatalogItemIds);
  const localSet = new Set(params.localItemIds);
  const itemsToPrune = params.localItemIds.filter((id) => !remoteSet.has(id));
  const itemsToKeepLocal = params.remoteCatalogItemIds.filter((id) => localSet.has(id));

  const allRemotePresentLocally = params.remoteCatalogItemIds.every((id) => localSet.has(id));
  const sameTimestamp =
    Boolean(params.localManifest) &&
    params.localManifest!.clientUpdatedAt === params.remoteClientUpdatedAt;
  const sameCount =
    Boolean(params.localManifest) &&
    params.localManifest!.catalogItemIds.length === params.remoteCatalogItemIds.length;

  const unchangedManifest =
    !params.forceRefresh &&
    sameTimestamp &&
    sameCount &&
    allRemotePresentLocally &&
    itemsToPrune.length === 0;

  return {
    unchangedManifest,
    itemsToKeepLocal,
    itemsToPrune,
  };
}

/**
 * Returns true if an imported part has an actual cloud/local payload or a URL
 * that isn't a known-missing asset stub.
 */
export function canAttemptLoadPart(
  part: { id?: string; payloadData?: string; payloadUrl?: string } | null | undefined,
  missingUrls: ReadonlySet<string>
): boolean {
  if (!part) return false;
  if (typeof part.payloadData === 'string' && part.payloadData.length > 0) return true;
  if (typeof part.payloadUrl === 'string' && part.payloadUrl.length > 0) {
    return !missingUrls.has(part.payloadUrl);
  }
  return false;
}

/**
 * Helper to execute async item downloads with bounded concurrency so 500+ phones
 * syncing simultaneously never flood Firestore or saturate mobile bandwidth.
 */
export async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

export interface UploadedAssetBlobDescriptor {
  blobKey: string;
  fallbackBlobKey?: string;
  label: string;
  kind:
    | 'bike-part'
    | 'wheel-part'
    | 'custom-part'
    | 'hdri'
    | 'map-mesh'
    | 'map-texture'
    | 'character'
    | 'clothing'
    | 'artwork';
  format: LocalCachedBlobRecord['format'];
  payloadData?: string;
  payloadUrl?: string;
  versionTag: string;
}

export interface LocalAssetBlobSyncResult {
  totalAssets: number;
  downloadedAssets: number;
  skippedCachedAssets: number;
  failedAssets: number;
  downloadedBytes: number;
  hadNetworkError: boolean;
  lastError: string | null;
}

function isRemoteOrServerAssetUrl(val: string | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  return (
    trimmed.startsWith('/api/dev/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  );
}

function formatFromPartFormat(
  fmt: string | undefined
): LocalCachedBlobRecord['format'] {
  if (fmt === 'obj') return 'obj';
  if (fmt === 'gltf') return 'text';
  return 'glb';
}

function appendPartDescriptors(
  list: UploadedAssetBlobDescriptor[],
  seenKeys: Set<string>,
  part: DevImportedPartSpec | null | undefined,
  kind: 'bike-part' | 'wheel-part' | 'custom-part',
  labelPrefix: string,
  itemUpdatedAt?: string
): void {
  if (!part || !part.id) return;
  const payloadData = typeof part.payloadData === 'string' ? part.payloadData : '';
  const payloadUrl = typeof part.payloadUrl === 'string' ? part.payloadUrl.trim() : '';
  if (!payloadData && !payloadUrl) return;

  const fallbackBlobKey = `part:${part.id}`;
  const blobKey = payloadUrl || fallbackBlobKey;
  if (seenKeys.has(blobKey)) return;
  seenKeys.add(blobKey);

  const label = part.name?.trim()
    ? `${labelPrefix}: ${part.name.trim()}`
    : `${labelPrefix} (${part.slot || 'mesh'})`;

  list.push({
    blobKey,
    ...(payloadUrl ? { fallbackBlobKey } : {}),
    label,
    kind,
    format: formatFromPartFormat(part.format),
    ...(payloadData ? { payloadData } : {}),
    ...(payloadUrl ? { payloadUrl } : {}),
    versionTag: payloadUrl || `${part.id}|${itemUpdatedAt || ''}`,
  });
}

/**
 * Enumerates every uploaded binary/mesh/HDRI/character/texture asset inside DevPublicState
 * so a joining device can verify and cache all game content locally in IndexedDB.
 */
export function collectUploadedAssetDescriptors(
  publicState: Partial<DevPublicState> | null | undefined
): UploadedAssetBlobDescriptor[] {
  if (!publicState) return [];
  const out: UploadedAssetBlobDescriptor[] = [];
  const seenKeys = new Set<string>();

  for (const bike of publicState.customBikes ?? []) {
    for (const part of bike.importedParts ?? []) {
      appendPartDescriptors(out, seenKeys, part, 'bike-part', bike.name || 'Custom Bike', bike.updatedAt);
    }
  }

  for (const [stockKey, bike] of Object.entries(publicState.stockBikeOverrides ?? {})) {
    for (const part of bike?.importedParts ?? []) {
      appendPartDescriptors(
        out,
        seenKeys,
        part,
        'bike-part',
        bike.name || stockKey,
        bike.updatedAt
      );
    }
  }

  for (const ws of publicState.customWheelsets ?? []) {
    appendPartDescriptors(
      out,
      seenKeys,
      ws.frontWheelPart,
      'wheel-part',
      ws.name || 'Wheelset',
      ws.updatedAt
    );
    appendPartDescriptors(
      out,
      seenKeys,
      ws.rearWheelPart,
      'wheel-part',
      ws.name || 'Wheelset',
      ws.updatedAt
    );
  }

  for (const cp of publicState.customParts ?? []) {
    appendPartDescriptors(out, seenKeys, cp.part, 'custom-part', cp.name || 'Part', cp.updatedAt);
  }

  for (const [mapId, hdri] of Object.entries(publicState.mapHdris ?? {})) {
    if (!hdri || hdri.enabled === false) continue;
    const payloadData = typeof hdri.payloadData === 'string' ? hdri.payloadData : '';
    const payloadUrl = typeof hdri.payloadUrl === 'string' ? hdri.payloadUrl.trim() : '';
    if (!payloadData && !payloadUrl) continue;
    const fallbackBlobKey = `hdri:${mapId}`;
    const blobKey = payloadUrl || fallbackBlobKey;
    if (seenKeys.has(blobKey)) continue;
    seenKeys.add(blobKey);
    out.push({
      blobKey,
      ...(payloadUrl ? { fallbackBlobKey } : {}),
      label: `Sky HDRI: ${hdri.name || mapId}`,
      kind: 'hdri',
      format: payloadData.trim().startsWith('data:') ? 'text' : 'binary',
      ...(payloadData ? { payloadData } : {}),
      ...(payloadUrl ? { payloadUrl } : {}),
      versionTag: payloadUrl || `${mapId}|${hdri.updatedAt || ''}`,
    });
  }

  for (const mesh of publicState.mapStudioMeshes ?? []) {
    const payloadData = typeof mesh.payloadData === 'string' ? mesh.payloadData : '';
    const payloadUrl = typeof mesh.payloadUrl === 'string' ? mesh.payloadUrl.trim() : '';
    if (!payloadData && !payloadUrl) continue;
    const fallbackBlobKey = `map-mesh:${mesh.id}`;
    const blobKey = payloadUrl || fallbackBlobKey;
    if (seenKeys.has(blobKey)) continue;
    seenKeys.add(blobKey);
    out.push({
      blobKey,
      ...(payloadUrl ? { fallbackBlobKey } : {}),
      label: `Map Mesh: ${mesh.name || mesh.id}`,
      kind: 'map-mesh',
      format: formatFromPartFormat(mesh.format),
      ...(payloadData ? { payloadData } : {}),
      ...(payloadUrl ? { payloadUrl } : {}),
      versionTag: payloadUrl || `${mesh.id}|${mesh.createdAt || ''}`,
    });
  }

  for (const tex of publicState.mapStudioTextures ?? []) {
    const payloadData = typeof tex.dataUri === 'string' ? tex.dataUri : '';
    const payloadUrl = typeof tex.payloadUrl === 'string' ? tex.payloadUrl.trim() : '';
    if (!payloadData && !payloadUrl) continue;
    const fallbackBlobKey = `map-texture:${tex.id}`;
    const blobKey = payloadUrl || fallbackBlobKey;
    if (seenKeys.has(blobKey)) continue;
    seenKeys.add(blobKey);
    out.push({
      blobKey,
      ...(payloadUrl ? { fallbackBlobKey } : {}),
      label: `Map Texture: ${tex.name || tex.id}`,
      kind: 'map-texture',
      format: payloadUrl ? 'binary' : 'text',
      ...(payloadData ? { payloadData } : {}),
      ...(payloadUrl ? { payloadUrl } : {}),
      versionTag: payloadUrl || `${tex.id}|${tex.createdAt || ''}`,
    });
  }

  for (const char of publicState.autoRigCharacters ?? []) {
    const payloadData = typeof char.payloadData === 'string' ? char.payloadData : '';
    const payloadUrl = typeof char.payloadUrl === 'string' ? char.payloadUrl.trim() : '';
    if (payloadData || payloadUrl) {
      const fallbackBlobKey = `character:${char.id}`;
      const blobKey = payloadUrl || fallbackBlobKey;
      if (!seenKeys.has(blobKey)) {
        seenKeys.add(blobKey);
        out.push({
          blobKey,
          ...(payloadUrl ? { fallbackBlobKey } : {}),
          label: `Rider Mesh: ${char.name || char.id}`,
          kind: 'character',
          format: formatFromPartFormat(char.format),
          ...(payloadData ? { payloadData } : {}),
          ...(payloadUrl ? { payloadUrl } : {}),
          versionTag: payloadUrl || `${char.id}|${char.updatedAt || ''}`,
        });
      }
    }
    for (const item of char.clothing ?? []) {
      const clData = typeof item.payloadData === 'string' ? item.payloadData : '';
      const clUrl = typeof item.payloadUrl === 'string' ? item.payloadUrl.trim() : '';
      if (!clData && !clUrl) continue;
      const fallbackBlobKey = `clothing:${char.id}:${item.id}`;
      const blobKey = clUrl || fallbackBlobKey;
      if (seenKeys.has(blobKey)) continue;
      seenKeys.add(blobKey);
      out.push({
        blobKey,
        ...(clUrl ? { fallbackBlobKey } : {}),
        label: `Gear Mesh: ${item.name || item.slot}`,
        kind: 'clothing',
        format: formatFromPartFormat(item.format),
        ...(clData ? { payloadData: clData } : {}),
        ...(clUrl ? { payloadUrl: clUrl } : {}),
        versionTag: clUrl || `${char.id}:${item.id}|${char.updatedAt || ''}`,
      });
    }
  }

  for (const art of publicState.customArtworks ?? []) {
    if (!isRemoteOrServerAssetUrl(art.path)) continue;
    const blobKey = art.path.trim();
    if (seenKeys.has(blobKey)) continue;
    seenKeys.add(blobKey);
    out.push({
      blobKey,
      label: `Artwork: ${art.name || art.id}`,
      kind: 'artwork',
      format: 'binary',
      payloadUrl: blobKey,
      versionTag: blobKey,
    });
  }

  return out;
}

/**
 * Verifies every uploaded mesh/HDRI/character/map asset against IndexedDB and
 * downloads missing or updated payloads with bounded concurrency.
 */
export async function cacheAllUploadedAssetsToLocal(
  publicState: Partial<DevPublicState> | null | undefined,
  options: {
    forceRefresh?: boolean;
    concurrency?: number;
    fetchFn?: typeof fetch;
    catalogItemCount?: number;
  } = {}
): Promise<LocalAssetBlobSyncResult> {
  await requestPersistentLocalStorage();
  const descriptors = collectUploadedAssetDescriptors(publicState);
  const catalogCount = Math.max(0, options.catalogItemCount ?? 0);
  const totalAssets = descriptors.length;

  if (totalAssets === 0) {
    emitLocalAssetSyncProgress({
      stage: 'up-to-date',
      totalItems: catalogCount,
      completedItems: catalogCount,
      downloadedItems: 0,
      skippedCachedItems: catalogCount,
      downloadedBytes: 0,
      activeLabel: '',
      message:
        catalogCount > 0
          ? `${catalogCount} cloud item${catalogCount === 1 ? '' : 's'} ready locally`
          : 'All uploaded meshes & assets up to date',
    });
    return {
      totalAssets: 0,
      downloadedAssets: 0,
      skippedCachedAssets: 0,
      failedAssets: 0,
      downloadedBytes: 0,
      hadNetworkError: false,
      lastError: null,
    };
  }

  emitLocalAssetSyncProgress({
    stage: 'checking',
    totalItems: totalAssets,
    completedItems: 0,
    downloadedItems: 0,
    skippedCachedItems: 0,
    downloadedBytes: 0,
    activeLabel: descriptors[0]?.label ?? '',
    message: `Checking ${totalAssets} uploaded mesh & asset file${totalAssets === 1 ? '' : 's'}…`,
  });

  const fetchImpl = options.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  let completedItems = 0;
  let downloadedAssets = 0;
  let skippedCachedAssets = 0;
  let failedAssets = 0;
  let downloadedBytes = 0;
  let hadNetworkError = false;
  let lastError: string | null = null;

  await runWithConcurrency(descriptors, Math.max(1, options.concurrency ?? 3), async (desc) => {
    try {
      if (!options.forceRefresh) {
        const primary = await getLocalAssetBlob(desc.blobKey);
        const existing =
          primary ?? (desc.fallbackBlobKey ? await getLocalAssetBlob(desc.fallbackBlobKey) : null);
        if (
          existing &&
          (existing.versionTag === desc.versionTag ||
            (Boolean(desc.payloadUrl) && existing.blobKey === desc.payloadUrl))
        ) {
          skippedCachedAssets++;
          completedItems++;
          emitLocalAssetSyncProgress({
            stage: downloadedAssets > 0 ? 'downloading' : 'checking',
            totalItems: totalAssets,
            completedItems,
            downloadedItems: downloadedAssets,
            skippedCachedItems: skippedCachedAssets,
            downloadedBytes,
            activeLabel: desc.label,
            message:
              downloadedAssets > 0
                ? `Downloaded ${downloadedAssets} · Verified ${completedItems}/${totalAssets}…`
                : `Verified ${completedItems}/${totalAssets} cached files…`,
          });
          return;
        }
      }

      if (desc.payloadData) {
        const byteSize = estimateValueByteSize(desc.payloadData);
        await putLocalAssetBlob({
          blobKey: desc.blobKey,
          format: desc.format,
          payload: desc.payloadData,
          byteSize,
          versionTag: desc.versionTag,
          savedAt: new Date().toISOString(),
        });
        downloadedAssets++;
        downloadedBytes += byteSize;
        completedItems++;
        emitLocalAssetSyncProgress({
          stage: 'downloading',
          totalItems: totalAssets,
          completedItems,
          downloadedItems: downloadedAssets,
          skippedCachedItems: skippedCachedAssets,
          downloadedBytes,
          activeLabel: desc.label,
          message: `Saved ${desc.label} (${completedItems}/${totalAssets})`,
        });
        return;
      }

      if (desc.payloadUrl && fetchImpl) {
        emitLocalAssetSyncProgress({
          stage: 'downloading',
          totalItems: totalAssets,
          completedItems,
          downloadedItems: downloadedAssets,
          skippedCachedItems: skippedCachedAssets,
          downloadedBytes,
          activeLabel: desc.label,
          message: `Downloading ${desc.label} (${completedItems + 1}/${totalAssets})…`,
        });

        const res = await fetchImpl(desc.payloadUrl);
        if (!res.ok) {
          failedAssets++;
          lastError = `Failed to download ${desc.label} (HTTP ${res.status})`;
          if (res.status >= 500 || res.status === 0) {
            hadNetworkError = true;
          }
          completedItems++;
          return;
        }
        const isText = desc.format === 'obj' || desc.format === 'text';
        const payload = isText ? await res.text() : await res.arrayBuffer();
        const byteSize = estimateValueByteSize(payload);
        await putLocalAssetBlob({
          blobKey: desc.blobKey,
          format: desc.format,
          payload,
          byteSize,
          versionTag: desc.versionTag,
          savedAt: new Date().toISOString(),
        });
        downloadedAssets++;
        downloadedBytes += byteSize;
        completedItems++;
        emitLocalAssetSyncProgress({
          stage: 'downloading',
          totalItems: totalAssets,
          completedItems,
          downloadedItems: downloadedAssets,
          skippedCachedItems: skippedCachedAssets,
          downloadedBytes,
          activeLabel: desc.label,
          message: `Downloaded ${desc.label} (${completedItems}/${totalAssets})`,
        });
        return;
      }

      completedItems++;
    } catch (err) {
      failedAssets++;
      hadNetworkError = true;
      lastError = err instanceof Error ? err.message : `Failed downloading ${desc.label}`;
      completedItems++;
    }
  });

  if (hadNetworkError && downloadedAssets === 0 && skippedCachedAssets === 0) {
    emitLocalAssetSyncProgress({
      stage: 'error',
      totalItems: totalAssets,
      completedItems,
      downloadedItems: downloadedAssets,
      skippedCachedItems: skippedCachedAssets,
      downloadedBytes,
      activeLabel: '',
      message: lastError || 'Could not download uploaded meshes (check connection)',
    });
  } else {
    emitLocalAssetSyncProgress({
      stage: 'up-to-date',
      totalItems: totalAssets,
      completedItems: totalAssets,
      downloadedItems: downloadedAssets,
      skippedCachedItems: skippedCachedAssets,
      downloadedBytes,
      activeLabel: '',
      message:
        downloadedAssets > 0
          ? `Downloaded ${downloadedAssets} mesh/asset file${downloadedAssets === 1 ? '' : 's'} to device`
          : `${totalAssets} uploaded mesh/asset file${totalAssets === 1 ? '' : 's'} verified locally`,
    });
  }

  return {
    totalAssets,
    downloadedAssets,
    skippedCachedAssets,
    failedAssets,
    downloadedBytes,
    hadNetworkError,
    lastError,
  };
}
