import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyAvailabilityBatch,
  applyPricingBatch,
  applyStockLimitsBatch,
  buildEffectivePricingMap,
  bumpSemverVersion,
  createDefaultDevMapEarningsMap,
  createDefaultDevStudioState,
  createDefaultDevTypographyConfig,
  createInitialVersionState,
  createStockOverrideBikeSpec,
  extractCustomAssetsFromBike,
  finalizeNewDevBikeSpec,
  formatVersionBadge,
  getCustomPartCatalogId,
  getCustomWheelsetCatalogId,
  getDefaultCatalogPrice,
  getInGameStockBikeSeeds,
  getItemStockInfo,
  getSeedAvailabilityCatalog,
  normalizeDevArtworkSpec,
  normalizeDevAutoRigCharacterSpec,
  normalizeDevAutoRigCharactersList,
  normalizeDevMapEarningsMap,
  normalizeDevTypographyConfig,
  normalizeAudienceAvailability,
  normalizeCatalogPrice,
  normalizeDevBikeTuneSpec,
  normalizeDevBikeTunesMap,
  normalizeDevCameraRigConfig,
  DEV_CHARACTER_DEFAULT_FRAME_KEY,
  normalizeDevCharacterRigConfig,
  normalizeDevCharacterRigConfigsMap,
  normalizeDevCustomBikeSpec,
  normalizeDevCustomPartSpec,
  normalizeDevMapHdriSpec,
  DEV_SPRINT_DEFAULT_FRAME_KEY,
  normalizeDevSprintRigConfig,
  normalizeDevSprintRigConfigsMap,
  normalizeDevWheelsetSpec,
  normalizeStockClaimedMap,
  normalizeStockLimitsMap,
  resolveCatalogItemPrice,
  toPublicDevState,
  VALID_DEV_MAP_IDS,
} from './devStudioMath.ts';
import {
  DEV_ACCOUNT_USERNAME,
  type DevAudienceAvailability,
  type DevArtworkSpec,
  type DevAutoRigCharacterSpec,
  type DevBikeTuneSpec,
  type DevCameraRigConfig,
  type DevCharacterRigConfig,
  type DevCustomBikeSpec,
  type DevCustomPartSpec,
  type DevCustomWheelsetSpec,
  type DevImportedPartSpec,
  type DevMapEarningsMap,
  type DevMapHdriSpec,
  type DevPublicState,
  type DevSprintRigConfig,
  type DevStudioState,
  type DevTypographyConfig,
  type DevVersionRelease,
} from './devStudioTypes.ts';
import { mergeAccountBackupArrays } from './accountStore.ts';
import type { AccountBackupPayload } from './accountTypes.ts';
import { normalizeMapStudioScene } from './mapStudioMath.ts';
import type {
  MapStudioMeshAsset,
  MapStudioScene,
  MapStudioTextureAsset,
} from './mapStudioTypes.ts';
import type { BikeCategory, MapId } from './types.ts';

export class DevStudioStore {
  private readonly filePath: string;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(filePath = path.resolve(process.cwd(), 'data', 'dev-studio.json')) {
    this.filePath = path.resolve(filePath);
    this.ensureStoreInitialized();
  }

  private ensureStoreInitialized(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      const initial = createDefaultDevStudioState();
      this.writeFileAtomic(initial);
    }
  }

  public getAssetsDir(): string {
    return path.join(path.dirname(this.filePath), 'dev-assets');
  }

  private sanitizeAssetSegment(raw: string): string {
    return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'asset';
  }

  private externalizeLargePartAsset(part: DevImportedPartSpec): {
    part: DevImportedPartSpec;
    changed: boolean;
  } {
    const assetsDir = this.getAssetsDir();
    let changed = false;
    const ensureAssetsDir = () => {
      if (!fs.existsSync(assetsDir)) {
        fs.mkdirSync(assetsDir, { recursive: true });
      }
    };
    let nextPart = part;
    if (part.payloadData && part.payloadData.length > 64 * 1024) {
      ensureAssetsDir();
      const ext = part.format === 'obj' ? 'obj' : part.format === 'gltf' ? 'gltf' : 'glb';
      const safeId = this.sanitizeAssetSegment(part.id);
      const filename = `${safeId}.${ext}`;
      const targetPath = path.join(assetsDir, filename);
      if (ext === 'glb') {
        const cleanB64 = part.payloadData.includes(',')
          ? part.payloadData.split(',')[1]
          : part.payloadData;
        fs.writeFileSync(targetPath, Buffer.from(cleanB64, 'base64'));
      } else {
        fs.writeFileSync(targetPath, part.payloadData, 'utf8');
      }
      changed = true;
      nextPart = {
        ...nextPart,
        payloadData: '',
        payloadUrl: `/api/dev/assets/${filename}`,
      };
    }

    if (nextPart.materialOverrides) {
      const texFields = [
        'mapDataUri',
        'alphaMapDataUri',
        'roughnessMapDataUri',
        'metalnessMapDataUri',
        'normalMapDataUri',
        'displacementMapDataUri',
      ] as const;
      let matsChanged = false;
      const nextMatOverrides = { ...nextPart.materialOverrides };
      for (const [scopeKey, mo] of Object.entries(nextMatOverrides)) {
        if (!mo) continue;
        let moChanged = false;
        const nextMo = { ...mo };
        for (const tf of texFields) {
          const val = nextMo[tf];
          if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 512 * 1024) {
            ensureAssetsDir();
            const mimeMatch = val.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
            const extRaw = (mimeMatch?.[1] || 'png').toLowerCase();
            const texExt =
              extRaw.includes('jpeg') || extRaw.includes('jpg')
                ? 'jpg'
                : extRaw.includes('webp')
                ? 'webp'
                : 'png';
            const safeTexId = this.sanitizeAssetSegment(`${nextPart.id}-${scopeKey}-${tf}`);
            const filename = `${safeTexId}.${texExt}`;
            const targetPath = path.join(assetsDir, filename);
            const cleanB64 = val.includes(',') ? val.split(',')[1] : val;
            fs.writeFileSync(targetPath, Buffer.from(cleanB64, 'base64'));
            nextMo[tf] = `/api/dev/assets/${filename}`;
            moChanged = true;
            matsChanged = true;
            changed = true;
          }
        }
        if (moChanged) {
          nextMatOverrides[scopeKey] = nextMo;
        }
      }
      if (matsChanged) {
        nextPart = {
          ...nextPart,
          materialOverrides: nextMatOverrides,
        };
      }
    }

    return { part: nextPart, changed };
  }

  private externalizeLargeAssets(bike: DevCustomBikeSpec): DevCustomBikeSpec {
    let changed = false;
    const nextParts = bike.importedParts.map((part) => {
      const res = this.externalizeLargePartAsset(part);
      if (res.changed) changed = true;
      return res.part;
    });
    if (!changed) return bike;
    return {
      ...bike,
      importedParts: nextParts,
    };
  }

  private externalizeWheelsetAssets(ws: DevCustomWheelsetSpec): DevCustomWheelsetSpec {
    let changed = false;
    let nextFront = ws.frontWheelPart;
    let nextRear = ws.rearWheelPart;
    if (nextFront) {
      const resF = this.externalizeLargePartAsset(nextFront);
      if (resF.changed) {
        changed = true;
        nextFront = resF.part;
      }
    }
    if (nextRear) {
      const resR = this.externalizeLargePartAsset(nextRear);
      if (resR.changed) {
        changed = true;
        nextRear = resR.part;
      }
    }
    if (!changed) return ws;
    return {
      ...ws,
      frontWheelPart: nextFront,
      rearWheelPart: nextRear,
    };
  }

  private externalizeCustomPartAssets(cp: DevCustomPartSpec): DevCustomPartSpec {
    const res = this.externalizeLargePartAsset(cp.part);
    if (!res.changed) return cp;
    return {
      ...cp,
      part: res.part,
    };
  }

  private externalizeLargeHdriAsset(hdri: DevMapHdriSpec): DevMapHdriSpec {
    if (!hdri.payloadData || hdri.payloadData.length <= 64 * 1024) {
      return hdri;
    }
    const assetsDir = this.getAssetsDir();
    if (!fs.existsSync(assetsDir)) {
      fs.mkdirSync(assetsDir, { recursive: true });
    }
    const ext = hdri.format || 'hdr';
    const cleanB64 = hdri.payloadData.includes(',')
      ? hdri.payloadData.split(',')[1]
      : hdri.payloadData;
    const rawBuf = Buffer.from(cleanB64, 'base64');
    const hash8 = crypto.createHash('sha256').update(rawBuf).digest('hex').slice(0, 10);
    const safeMap = this.sanitizeAssetSegment(hdri.mapId);
    const filename = `hdri-${safeMap}-${hash8}.${ext}`;
    const targetPath = path.join(assetsDir, filename);
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, rawBuf);
    }
    return {
      ...hdri,
      payloadData: '',
      payloadUrl: `/api/dev/assets/${filename}`,
    };
  }

  private externalizeLargeArtworkAsset(artwork: DevArtworkSpec): DevArtworkSpec {
    const val = artwork.path;
    if (!val || !val.startsWith('data:image/') || val.length <= 64 * 1024) {
      return artwork;
    }
    const assetsDir = this.getAssetsDir();
    if (!fs.existsSync(assetsDir)) {
      fs.mkdirSync(assetsDir, { recursive: true });
    }
    const mimeMatch = val.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
    const extRaw = (mimeMatch?.[1] || 'png').toLowerCase();
    const ext =
      extRaw.includes('jpeg') || extRaw.includes('jpg')
        ? 'jpg'
        : extRaw.includes('webp')
        ? 'webp'
        : extRaw.includes('gif')
        ? 'gif'
        : extRaw.includes('svg')
        ? 'svg'
        : 'png';
    const cleanB64 = val.includes(',') ? val.split(',')[1] : val;
    const rawBuf = Buffer.from(cleanB64, 'base64');
    const hash10 = crypto.createHash('sha256').update(rawBuf).digest('hex').slice(0, 10);
    const safeId = this.sanitizeAssetSegment(artwork.id);
    const filename = `artwork-${safeId}-${hash10}.${ext}`;
    const targetPath = path.join(assetsDir, filename);
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, rawBuf);
    }
    return {
      ...artwork,
      path: `/api/dev/assets/${filename}`,
    };
  }

  private externalizeAutoRigCharacterAssets(char: DevAutoRigCharacterSpec): DevAutoRigCharacterSpec {
    const assetsDir = this.getAssetsDir();
    const writeModel = (
      id: string,
      format: 'glb' | 'gltf' | 'obj',
      payloadData: string
    ): { payloadData: string; payloadUrl?: string } | null => {
      if (!payloadData || payloadData.length <= 64 * 1024) return null;
      if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
      const ext = format === 'obj' ? 'obj' : format === 'gltf' ? 'gltf' : 'glb';
      const filename = `char-${this.sanitizeAssetSegment(id)}.${ext}`;
      const targetPath = path.join(assetsDir, filename);
      if (ext === 'glb') {
        const cleanB64 = payloadData.includes(',') ? payloadData.split(',')[1] : payloadData;
        fs.writeFileSync(targetPath, Buffer.from(cleanB64, 'base64'));
      } else {
        fs.writeFileSync(targetPath, payloadData, 'utf8');
      }
      return { payloadData: '', payloadUrl: `/api/dev/assets/${filename}` };
    };

    let nextChar = char;
    const extBase = writeModel(char.id, char.format, char.payloadData);
    if (extBase) {
      nextChar = { ...nextChar, payloadData: extBase.payloadData, payloadUrl: extBase.payloadUrl };
    }
    let clothChanged = false;
    const nextClothing = char.clothing.map((c) => {
      const extC = writeModel(`${char.id}-${c.id}`, c.format, c.payloadData);
      if (!extC) return c;
      clothChanged = true;
      return { ...c, payloadData: extC.payloadData, payloadUrl: extC.payloadUrl };
    });
    if (clothChanged) {
      nextChar = { ...nextChar, clothing: nextClothing };
    }
    return nextChar;
  }

  private writeFileAtomic(data: DevStudioState): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private readStore(): DevStudioState {
    this.ensureStoreInitialized();
    const defaults = createDefaultDevStudioState();
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DevStudioState> & {
        availability?: Record<string, unknown>;
      };
      const seedAvailability: Record<string, DevAudienceAvailability> = {
        ...defaults.availability,
      };
      if (parsed.availability && typeof parsed.availability === 'object') {
        for (const [k, v] of Object.entries(parsed.availability)) {
          const fallback = defaults.availability[k]
            ? defaults.availability[k].players
            : !k.startsWith('bike:dev:');
          seedAvailability[k] = normalizeAudienceAvailability(v, fallback);
        }
      }
      // Guarantee any newly coded stock items exist in availability map
      for (const item of getSeedAvailabilityCatalog()) {
        if (seedAvailability[item.id] === undefined) {
          seedAvailability[item.id] = {
            dev: item.availableForDev,
            players: item.availableForPlayers,
          };
        }
      }

      let migratedLegacyAssets = false;
      const customBikes: DevCustomBikeSpec[] = [];
      if (Array.isArray(parsed.customBikes)) {
        for (const b of parsed.customBikes) {
          const rawNorm = normalizeDevCustomBikeSpec(b);
          if (rawNorm) {
            const norm = this.externalizeLargeAssets(rawNorm);
            if (norm !== rawNorm) migratedLegacyAssets = true;
            norm.isStockOverride = false;
            const bikeKey = `bike:dev:${norm.id}`;
            if (seedAvailability[bikeKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[bikeKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[bikeKey].dev || seedAvailability[bikeKey].players;
            }
            customBikes.push(norm);
          }
        }
      }

      const customWheelsets: DevCustomWheelsetSpec[] = [];
      if (Array.isArray(parsed.customWheelsets)) {
        for (const w of parsed.customWheelsets) {
          const rawNorm = normalizeDevWheelsetSpec(w);
          if (rawNorm) {
            const norm = this.externalizeWheelsetAssets(rawNorm);
            if (norm !== rawNorm) migratedLegacyAssets = true;
            const wsKey = getCustomWheelsetCatalogId(norm);
            if (seedAvailability[wsKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[wsKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[wsKey].dev || seedAvailability[wsKey].players;
            }
            customWheelsets.push(norm);
          }
        }
      }

      const customParts: DevCustomPartSpec[] = [];
      if (Array.isArray(parsed.customParts)) {
        for (const cp of parsed.customParts) {
          const rawNorm = normalizeDevCustomPartSpec(cp);
          if (rawNorm) {
            const norm = this.externalizeCustomPartAssets(rawNorm);
            if (norm !== rawNorm) migratedLegacyAssets = true;
            const partKey = getCustomPartCatalogId(norm);
            if (seedAvailability[partKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[partKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[partKey].dev || seedAvailability[partKey].players;
            }
            customParts.push(norm);
          }
        }
      }

      const stockSeeds = getInGameStockBikeSeeds();
      const stockSeedIds = new Set(stockSeeds.map((s) => s.id));
      const stockBikeOverrides: Record<string, DevCustomBikeSpec> = {};
      if (parsed.stockBikeOverrides && typeof parsed.stockBikeOverrides === 'object') {
        for (const [k, rawOv] of Object.entries(parsed.stockBikeOverrides)) {
          if (!stockSeedIds.has(k)) continue;
          const rawNorm = normalizeDevCustomBikeSpec(rawOv);
          if (rawNorm) {
            const norm = this.externalizeLargeAssets(rawNorm);
            if (norm !== rawNorm) migratedLegacyAssets = true;
            stockBikeOverrides[k] = createStockOverrideBikeSpec(k, norm);
          }
        }
      }

      const mapHdris: Partial<Record<MapId, DevMapHdriSpec>> = {};
      if (parsed.mapHdris && typeof parsed.mapHdris === 'object') {
        for (const [k, rawHdri] of Object.entries(parsed.mapHdris)) {
          const mapId = k as MapId;
          if (!VALID_DEV_MAP_IDS.has(mapId)) continue;
          const rawNorm = normalizeDevMapHdriSpec(rawHdri, mapId);
          if (rawNorm) {
            const extNorm = this.externalizeLargeHdriAsset(rawNorm);
            if (extNorm !== rawNorm) migratedLegacyAssets = true;
            mapHdris[mapId] = extNorm;
          }
        }
      }

      const fallbackVer = createInitialVersionState();
      const rawVer = parsed.versionState;
      const versionState =
        rawVer && typeof rawVer === 'object' && typeof rawVer.currentVersion === 'string'
          ? {
              currentVersion: rawVer.currentVersion,
              releases:
                Array.isArray(rawVer.releases) && rawVer.releases.length > 0
                  ? rawVer.releases
                  : fallbackVer.releases,
            }
          : fallbackVer;

      const rawPricing =
        parsed && typeof parsed === 'object' && 'pricing' in parsed && parsed.pricing && typeof parsed.pricing === 'object'
          ? (parsed.pricing as Record<string, unknown>)
          : undefined;

      const seedPricing: Record<string, number> = {
        ...defaults.pricing,
      };
      if (rawPricing) {
        for (const [k, v] of Object.entries(rawPricing)) {
          if (typeof k === 'string' && !k.startsWith('feature:')) {
            seedPricing[k] = normalizeCatalogPrice(v, getDefaultCatalogPrice(k));
          }
        }
      }
      for (const b of customBikes) {
        const key = `bike:dev:${b.id}`;
        const resolved = resolveCatalogItemPrice(seedPricing, key, b.price);
        seedPricing[key] = resolved;
        b.price = resolved;
      }
      for (const ws of customWheelsets) {
        const key = getCustomWheelsetCatalogId(ws);
        const resolved = resolveCatalogItemPrice(seedPricing, key, ws.price);
        seedPricing[key] = resolved;
        ws.price = resolved;
      }
      for (const cp of customParts) {
        const key = getCustomPartCatalogId(cp);
        const resolved = resolveCatalogItemPrice(seedPricing, key, cp.price);
        seedPricing[key] = resolved;
        cp.price = resolved;
      }
      for (const [stockId, ov] of Object.entries(stockBikeOverrides)) {
        const key = `bike:${stockId}`;
        const resolved = resolveCatalogItemPrice(seedPricing, key, ov.price);
        seedPricing[key] = resolved;
        ov.price = resolved;
      }

      const sprintConfig = normalizeDevSprintRigConfig(parsed.sprintConfig);
      const mtbSprintConfig = normalizeDevSprintRigConfig(parsed.mtbSprintConfig);
      const rawSprintConfigs =
        parsed.sprintConfigs ??
        (parsed.sprintConfig && typeof parsed.sprintConfig === 'object'
          ? (parsed.sprintConfig as { byBike?: Record<string, Partial<DevSprintRigConfig>> }).byBike
          : undefined);
      const sprintConfigs = normalizeDevSprintRigConfigsMap(rawSprintConfigs);
      const characterConfig = normalizeDevCharacterRigConfig(parsed.characterConfig);
      const rawCharConfigs =
        parsed.characterConfigs ??
        (parsed.characterConfig && typeof parsed.characterConfig === 'object'
          ? (parsed.characterConfig as { byBike?: Record<string, Partial<DevCharacterRigConfig>> }).byBike
          : undefined);
      const characterConfigs = normalizeDevCharacterRigConfigsMap(rawCharConfigs);
      const cameraConfig = normalizeDevCameraRigConfig(parsed.cameraConfig);
      const bikeTunes = normalizeDevBikeTunesMap(parsed.bikeTunes);

      const customArtworks: DevArtworkSpec[] = [];
      if (Array.isArray(parsed.customArtworks)) {
        for (const a of parsed.customArtworks) {
          const norm = normalizeDevArtworkSpec(a);
          if (norm) {
            const extNorm = this.externalizeLargeArtworkAsset(norm);
            if (extNorm !== norm) migratedLegacyAssets = true;
            customArtworks.push(extNorm);
          }
        }
      }

      const stockLimits = normalizeStockLimitsMap(parsed.stockLimits);
      const stockClaimed = normalizeStockClaimedMap(parsed.stockClaimed);
      const accounts = mergeAccountBackupArrays(parsed.accounts, undefined, 'import');

      const mapStudioScenes: Partial<Record<MapId, MapStudioScene>> = {};
      if (parsed.mapStudioScenes && typeof parsed.mapStudioScenes === 'object') {
        for (const [k, rawScene] of Object.entries(parsed.mapStudioScenes)) {
          const mId = k as MapId;
          if (!VALID_DEV_MAP_IDS.has(mId)) continue;
          mapStudioScenes[mId] = normalizeMapStudioScene(rawScene, mId);
        }
      }
      const mapStudioMeshes: MapStudioMeshAsset[] = Array.isArray(parsed.mapStudioMeshes)
        ? parsed.mapStudioMeshes
        : [];
      const mapStudioTextures: MapStudioTextureAsset[] = Array.isArray(parsed.mapStudioTextures)
        ? parsed.mapStudioTextures
        : [];

      const autoRigCharacters = normalizeDevAutoRigCharactersList(parsed.autoRigCharacters).map((c) =>
        this.externalizeAutoRigCharacterAssets(c)
      );
      const typography = normalizeDevTypographyConfig(parsed.typography);
      const mapEarnings: DevMapEarningsMap = {
        ...createDefaultDevMapEarningsMap(),
        ...normalizeDevMapEarningsMap(parsed.mapEarnings),
      };

      const loadedState: DevStudioState = {
        version: typeof parsed.version === 'number' ? parsed.version : 3,
        availability: seedAvailability,
        pricing: buildEffectivePricingMap({
          pricing: seedPricing,
          customBikes,
          customWheelsets,
          customParts,
          stockBikeOverrides,
        }),
        stockLimits,
        stockClaimed,
        customBikes,
        customWheelsets,
        customParts,
        stockBikeOverrides,
        mapHdris,
        mapStudioScenes,
        mapStudioMeshes,
        mapStudioTextures,
        customArtworks,
        autoRigCharacters,
        typography,
        mapEarnings,
        sprintConfig,
        mtbSprintConfig,
        sprintConfigs,
        characterConfig,
        characterConfigs,
        cameraConfig,
        bikeTunes,
        versionState,
        ...(accounts.length > 0 ? { accounts } : {}),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : defaults.updatedAt,
      };
      if (migratedLegacyAssets) {
        try {
          this.writeFileAtomic(loadedState);
        } catch {
          // ignore read-only migration failure
        }
      }
      return loadedState;
    } catch {
      return defaults;
    }
  }

  private runSerialized<T>(fn: () => T): Promise<T> {
    const task = this.writeQueue.then(fn, fn);
    this.writeQueue = task.catch(() => {});
    return task;
  }

  public getStudioState(): DevStudioState {
    return this.readStore();
  }

  public getPublicState(viewerIsDev = false): DevPublicState {
    return toPublicDevState(this.readStore(), viewerIsDev);
  }

  public async syncAccountsSnapshot(
    activeServerBackups: AccountBackupPayload[]
  ): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const mergedAccounts = mergeAccountBackupArrays(
        store.accounts ?? [],
        activeServerBackups,
        'snapshot'
      );
      const prevJson = JSON.stringify(store.accounts ?? []);
      const nextJson = JSON.stringify(mergedAccounts);
      if (prevJson === nextJson) {
        return {
          ...store,
          ...(mergedAccounts.length > 0 ? { accounts: mergedAccounts } : {}),
        };
      }
      const nextState: DevStudioState = {
        ...store,
        ...(mergedAccounts.length > 0 ? { accounts: mergedAccounts } : {}),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveCustomBike(
    rawBike: unknown,
    options: { markUnavailableOnFinish?: boolean; partPrices?: Record<string, number> } = {}
  ): Promise<{ state: DevStudioState; bike: DevCustomBikeSpec } | null> {
    const rawNormalized = normalizeDevCustomBikeSpec(rawBike);
    if (!rawNormalized) return null;
    const normalized = this.externalizeLargeAssets(rawNormalized);
    normalized.isStockOverride = false;

    return this.runSerialized(() => {
      const store = this.readStore();
      const idx = store.customBikes.findIndex((b) => b.id === normalized.id);
      const shouldForceUnavailable = options.markUnavailableOnFinish !== false;
      const prevEntry = store.availability[`bike:dev:${normalized.id}`];
      const baseSavedBike: DevCustomBikeSpec = shouldForceUnavailable
        ? finalizeNewDevBikeSpec(normalized)
        : {
            ...normalized,
            available: prevEntry ? prevEntry.dev || prevEntry.players : normalized.available,
            updatedAt: new Date().toISOString(),
          };

      const extracted = extractCustomAssetsFromBike(
        baseSavedBike,
        store.customParts ?? [],
        store.customWheelsets ?? [],
        { partPrices: options.partPrices, defaultPrice: 0 }
      );
      const savedBike = extracted.bike;

      const nextBikes = [...store.customBikes];
      if (idx >= 0) {
        nextBikes[idx] = savedBike;
      } else {
        nextBikes.unshift(savedBike);
      }

      const bikeKey = `bike:dev:${savedBike.id}`;
      const existingPrice = store.pricing?.[bikeKey];
      const finalPrice =
        rawNormalized.price !== undefined
          ? normalizeCatalogPrice(rawNormalized.price, 0)
          : resolveCatalogItemPrice(store.pricing, bikeKey, 0);
      const resolvedExistingOrNext =
        existingPrice !== undefined && rawNormalized.price === undefined
          ? existingPrice
          : finalPrice;
      savedBike.price = resolvedExistingOrNext;

      const nextAvailability = {
        ...store.availability,
        [bikeKey]: shouldForceUnavailable
          ? { dev: false, players: false }
          : prevEntry ?? {
              dev: Boolean(savedBike.available),
              players: Boolean(savedBike.available),
            },
      };
      for (const catId of [...extracted.newPartCatalogIds, ...extracted.newWheelsetCatalogIds]) {
        if (!nextAvailability[catId]) {
          nextAvailability[catId] = { dev: true, players: true };
        }
      }

      const nextPricing = {
        ...(store.pricing ?? {}),
        [bikeKey]: resolvedExistingOrNext,
      };
      for (const cp of extracted.customParts) {
        const key = getCustomPartCatalogId(cp);
        const explicitPrice = options.partPrices?.[cp.part.id];
        if (explicitPrice !== undefined) {
          cp.price = normalizeCatalogPrice(explicitPrice, 0);
          nextPricing[key] = cp.price;
        } else if (nextPricing[key] === undefined) {
          nextPricing[key] = normalizeCatalogPrice(cp.price, 0);
        }
      }
      for (const cw of extracted.customWheelsets) {
        const key = getCustomWheelsetCatalogId(cw);
        const frontPrice = cw.frontWheelPart ? options.partPrices?.[cw.frontWheelPart.id] : undefined;
        const rearPrice = cw.rearWheelPart ? options.partPrices?.[cw.rearWheelPart.id] : undefined;
        const explicitPrice = frontPrice ?? rearPrice;
        if (explicitPrice !== undefined) {
          cw.price = normalizeCatalogPrice(explicitPrice, 0);
          nextPricing[key] = cw.price;
        } else if (nextPricing[key] === undefined) {
          nextPricing[key] = normalizeCatalogPrice(cw.price, 0);
        }
      }

      const nextState: DevStudioState = {
        ...store,
        availability: nextAvailability,
        pricing: nextPricing,
        customBikes: nextBikes,
        customParts: extracted.customParts,
        customWheelsets: extracted.customWheelsets,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, bike: savedBike };
    });
  }

  public async saveStockBikeOverride(
    rawBike: unknown,
    options: { partPrices?: Record<string, number> } = {}
  ): Promise<{ state: DevStudioState; bike: DevCustomBikeSpec } | null> {
    const rawNormalized = normalizeDevCustomBikeSpec(rawBike);
    if (!rawNormalized) return null;
    const normalized = this.externalizeLargeAssets(rawNormalized);
    const stockSeeds = getInGameStockBikeSeeds();
    const targetId = stockSeeds.some((s) => s.id === normalized.baseFramesetId)
      ? normalized.baseFramesetId
      : stockSeeds.some((s) => s.id === normalized.id)
      ? normalized.id
      : '';
    if (!targetId) return null;

    const nowIso = new Date().toISOString();
    const baseOverride = createStockOverrideBikeSpec(targetId, {
      ...normalized,
      id: targetId,
      baseFramesetId: targetId,
      isStockOverride: true,
      updatedAt: nowIso,
    });

    return this.runSerialized(() => {
      const store = this.readStore();
      const extracted = extractCustomAssetsFromBike(
        baseOverride,
        store.customParts ?? [],
        store.customWheelsets ?? [],
        { partPrices: options.partPrices, defaultPrice: 0 }
      );
      const savedOverride = extracted.bike;
      const availEntry = store.availability[`bike:${targetId}`];
      if (availEntry) {
        savedOverride.available = availEntry.dev || availEntry.players;
      }
      const stockKey = `bike:${targetId}`;
      const finalPrice =
        rawNormalized.price !== undefined
          ? normalizeCatalogPrice(rawNormalized.price, getDefaultCatalogPrice(stockKey))
          : resolveCatalogItemPrice(store.pricing, stockKey, savedOverride.price);
      savedOverride.price = finalPrice;

      const nextAvailability = { ...store.availability };
      for (const catId of [...extracted.newPartCatalogIds, ...extracted.newWheelsetCatalogIds]) {
        if (!nextAvailability[catId]) {
          nextAvailability[catId] = { dev: true, players: true };
        }
      }

      const nextPricing: Record<string, number> = {
        ...(store.pricing ?? {}),
        [stockKey]: finalPrice,
      };
      for (const cp of extracted.customParts) {
        const key = getCustomPartCatalogId(cp);
        const explicitPrice = options.partPrices?.[cp.part.id];
        if (explicitPrice !== undefined) {
          cp.price = normalizeCatalogPrice(explicitPrice, 0);
          nextPricing[key] = cp.price;
        } else if (nextPricing[key] === undefined) {
          nextPricing[key] = normalizeCatalogPrice(cp.price, 0);
        }
      }
      for (const cw of extracted.customWheelsets) {
        const key = getCustomWheelsetCatalogId(cw);
        const frontPrice = cw.frontWheelPart ? options.partPrices?.[cw.frontWheelPart.id] : undefined;
        const rearPrice = cw.rearWheelPart ? options.partPrices?.[cw.rearWheelPart.id] : undefined;
        const explicitPrice = frontPrice ?? rearPrice;
        if (explicitPrice !== undefined) {
          cw.price = normalizeCatalogPrice(explicitPrice, 0);
          nextPricing[key] = cw.price;
        } else if (nextPricing[key] === undefined) {
          nextPricing[key] = normalizeCatalogPrice(cw.price, 0);
        }
      }

      const nextState: DevStudioState = {
        ...store,
        availability: nextAvailability,
        pricing: nextPricing,
        customParts: extracted.customParts,
        customWheelsets: extracted.customWheelsets,
        stockBikeOverrides: {
          ...store.stockBikeOverrides,
          [targetId]: savedOverride,
        },
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, bike: savedOverride };
    });
  }

  public async deleteStockBikeOverride(stockId: string): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextOverrides = { ...store.stockBikeOverrides };
      delete nextOverrides[stockId];
      const nextState: DevStudioState = {
        ...store,
        stockBikeOverrides: nextOverrides,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async deleteCustomBike(bikeId: string): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextBikes = store.customBikes.filter((b) => b.id !== bikeId);
      const nextAvail = { ...store.availability };
      delete nextAvail[`bike:dev:${bikeId}`];
      const nextPricing = { ...(store.pricing ?? {}) };
      delete nextPricing[`bike:dev:${bikeId}`];
      const nextCharConfigs = normalizeDevCharacterRigConfigsMap(store.characterConfigs);
      delete nextCharConfigs[`dev:${bikeId}`];
      const nextSprintConfigs = normalizeDevSprintRigConfigsMap(store.sprintConfigs);
      delete nextSprintConfigs[`dev:${bikeId}`];
      const nextState: DevStudioState = {
        ...store,
        availability: nextAvail,
        pricing: nextPricing,
        customBikes: nextBikes,
        characterConfigs: nextCharConfigs,
        sprintConfigs: nextSprintConfigs,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveCustomWheelset(
    rawWheelset: unknown
  ): Promise<{ state: DevStudioState; wheelset: DevCustomWheelsetSpec } | null> {
    const rawNormalized = normalizeDevWheelsetSpec(rawWheelset);
    if (!rawNormalized) return null;
    const normalized = this.externalizeWheelsetAssets(rawNormalized);

    return this.runSerialized(() => {
      const store = this.readStore();
      const prevList = store.customWheelsets ?? [];
      const idx = prevList.findIndex((w) => w.id === normalized.id);
      const wsKey = getCustomWheelsetCatalogId(normalized);
      const prevEntry = store.availability[wsKey];
      const nextAvailFlag =
        rawNormalized.available !== undefined
          ? Boolean(rawNormalized.available)
          : prevEntry
          ? prevEntry.dev || prevEntry.players
          : true;

      const finalPrice =
        rawNormalized.price !== undefined
          ? normalizeCatalogPrice(rawNormalized.price, 0)
          : resolveCatalogItemPrice(store.pricing, wsKey, 0);

      const savedWheelset: DevCustomWheelsetSpec = {
        ...normalized,
        available: nextAvailFlag,
        price: finalPrice,
        updatedAt: new Date().toISOString(),
      };

      const nextWheelsets = [...prevList];
      if (idx >= 0) {
        nextWheelsets[idx] = savedWheelset;
      } else {
        nextWheelsets.unshift(savedWheelset);
      }

      const nextAvailability = {
        ...store.availability,
        [wsKey]:
          rawNormalized.available !== undefined
            ? { dev: nextAvailFlag, players: nextAvailFlag }
            : prevEntry ?? { dev: nextAvailFlag, players: nextAvailFlag },
      };

      const nextPricing = {
        ...(store.pricing ?? {}),
        [wsKey]: finalPrice,
      };

      const nextState: DevStudioState = {
        ...store,
        availability: nextAvailability,
        pricing: nextPricing,
        customWheelsets: nextWheelsets,
        updatedAt: savedWheelset.updatedAt,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, wheelset: savedWheelset };
    });
  }

  public async deleteCustomWheelset(wheelsetId: string): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextWheelsets = (store.customWheelsets ?? []).filter((w) => w.id !== wheelsetId);
      const nextAvail = { ...store.availability };
      delete nextAvail[`part:wheelset:custom:${wheelsetId}`];
      delete nextAvail[`part:mtb-wheelset:custom:${wheelsetId}`];
      const nextPricing = { ...(store.pricing ?? {}) };
      delete nextPricing[`part:wheelset:custom:${wheelsetId}`];
      delete nextPricing[`part:mtb-wheelset:custom:${wheelsetId}`];
      const nextState: DevStudioState = {
        ...store,
        availability: nextAvail,
        pricing: nextPricing,
        customWheelsets: nextWheelsets,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveCustomPart(
    rawPart: unknown
  ): Promise<{ state: DevStudioState; part: DevCustomPartSpec } | null> {
    const rawNormalized = normalizeDevCustomPartSpec(rawPart);
    if (!rawNormalized) return null;
    const normalized = this.externalizeCustomPartAssets(rawNormalized);

    return this.runSerialized(() => {
      const store = this.readStore();
      const prevList = store.customParts ?? [];
      const idx = prevList.findIndex((p) => p.id === normalized.id);
      const partKey = getCustomPartCatalogId(normalized);
      const prevEntry = store.availability[partKey];
      const nextAvailFlag =
        rawNormalized.available !== undefined
          ? Boolean(rawNormalized.available)
          : prevEntry
          ? prevEntry.dev || prevEntry.players
          : true;

      const finalPrice =
        rawNormalized.price !== undefined
          ? normalizeCatalogPrice(rawNormalized.price, 0)
          : resolveCatalogItemPrice(store.pricing, partKey, 0);

      const savedPart: DevCustomPartSpec = {
        ...normalized,
        available: nextAvailFlag,
        price: finalPrice,
        updatedAt: new Date().toISOString(),
      };

      const nextParts = [...prevList];
      if (idx >= 0) {
        nextParts[idx] = savedPart;
      } else {
        nextParts.unshift(savedPart);
      }

      const nextAvailability = {
        ...store.availability,
        [partKey]:
          rawNormalized.available !== undefined
            ? { dev: nextAvailFlag, players: nextAvailFlag }
            : prevEntry ?? { dev: nextAvailFlag, players: nextAvailFlag },
      };

      const nextPricing = {
        ...(store.pricing ?? {}),
        [partKey]: finalPrice,
      };

      const nextState: DevStudioState = {
        ...store,
        availability: nextAvailability,
        pricing: nextPricing,
        customParts: nextParts,
        updatedAt: savedPart.updatedAt,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, part: savedPart };
    });
  }

  public async deleteCustomPart(partId: string): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const target = (store.customParts ?? []).find((p) => p.id === partId);
      const nextParts = (store.customParts ?? []).filter((p) => p.id !== partId);
      const nextAvail = { ...store.availability };
      const nextPricing = { ...(store.pricing ?? {}) };
      const keysToRemove = new Set<string>([
        `part:fixie-fork:custom:${partId}`,
        `part:mtb-fork:custom:${partId}`,
        `part:crankset:custom:${partId}`,
        `part:mtb-crankset:custom:${partId}`,
        `part:pedal:custom:${partId}`,
        `part:handlebar:custom:${partId}`,
        `part:mtb-handlebar:custom:${partId}`,
        `part:stem:custom:${partId}`,
        `part:custom-part:custom:${partId}`,
      ]);
      if (target) {
        keysToRemove.add(getCustomPartCatalogId(target));
      }
      for (const key of keysToRemove) {
        delete nextAvail[key];
        delete nextPricing[key];
      }
      const nextState: DevStudioState = {
        ...store,
        availability: nextAvail,
        pricing: nextPricing,
        customParts: nextParts,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveMapHdri(
    rawHdri: unknown
  ): Promise<{ state: DevStudioState; hdri: DevMapHdriSpec } | null> {
    const rawNormalized = normalizeDevMapHdriSpec(rawHdri);
    if (!rawNormalized) return null;
    const normalized = this.externalizeLargeHdriAsset({
      ...rawNormalized,
      updatedAt: new Date().toISOString(),
    });
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextState: DevStudioState = {
        ...store,
        mapHdris: {
          ...(store.mapHdris ?? {}),
          [normalized.mapId]: normalized,
        },
        updatedAt: normalized.updatedAt,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, hdri: normalized };
    });
  }

  public async saveMapHdrisBatch(
    rawHdris: unknown[]
  ): Promise<{ state: DevStudioState; savedCount: number }> {
    const prepared: DevMapHdriSpec[] = [];
    const nowIso = new Date().toISOString();
    for (const item of rawHdris) {
      const norm = normalizeDevMapHdriSpec(item);
      if (norm) {
        prepared.push(this.externalizeLargeHdriAsset({ ...norm, updatedAt: nowIso }));
      }
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextMapHdris: Partial<Record<MapId, DevMapHdriSpec>> = { ...(store.mapHdris ?? {}) };
      for (const item of prepared) {
        nextMapHdris[item.mapId] = item;
      }
      const nextState: DevStudioState = {
        ...store,
        mapHdris: nextMapHdris,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, savedCount: prepared.length };
    });
  }

  public async deleteMapHdri(mapId: MapId): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextMapHdris = { ...(store.mapHdris ?? {}) };
      delete nextMapHdris[mapId];
      const nextState: DevStudioState = {
        ...store,
        mapHdris: nextMapHdris,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveSprintConfig(
    rawSprint: unknown,
    chassis: BikeCategory = 'fixie',
    frameKey?: string | null
  ): Promise<{
    state: DevStudioState;
    sprintConfig: DevSprintRigConfig;
    mtbSprintConfig: DevSprintRigConfig;
    sprintConfigs: Record<string, DevSprintRigConfig>;
    chassis: BikeCategory;
  } | null> {
    if (!rawSprint || typeof rawSprint !== 'object') return null;
    const targetChassis: BikeCategory = chassis === 'mtb' ? 'mtb' : 'fixie';
    const nowIso = new Date().toISOString();
    const normalized = normalizeDevSprintRigConfig({
      ...(rawSprint as Partial<DevSprintRigConfig>),
      updatedAt: nowIso,
    });
    const cleanFrameKey =
      typeof frameKey === 'string' &&
      frameKey.trim() &&
      frameKey.trim() !== DEV_SPRINT_DEFAULT_FRAME_KEY
        ? frameKey.trim().slice(0, 120)
        : null;
    if (
      cleanFrameKey === '__proto__' ||
      cleanFrameKey === 'constructor' ||
      cleanFrameKey === 'prototype'
    ) {
      return null;
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const currentFixie = normalizeDevSprintRigConfig(store.sprintConfig);
      const currentMtb = normalizeDevSprintRigConfig(store.mtbSprintConfig);
      const prevMap = normalizeDevSprintRigConfigsMap(store.sprintConfigs);
      if (cleanFrameKey) {
        const nextMap: Record<string, DevSprintRigConfig> = {
          ...prevMap,
          [cleanFrameKey]: normalized,
        };
        const nextState: DevStudioState = {
          ...store,
          sprintConfig: currentFixie,
          mtbSprintConfig: currentMtb,
          sprintConfigs: nextMap,
          updatedAt: nowIso,
        };
        this.writeFileAtomic(nextState);
        return {
          state: nextState,
          sprintConfig: currentFixie,
          mtbSprintConfig: currentMtb,
          sprintConfigs: nextMap,
          chassis: targetChassis,
        };
      }
      const nextFixie = targetChassis === 'fixie' ? normalized : currentFixie;
      const nextMtb = targetChassis === 'mtb' ? normalized : currentMtb;
      const nextState: DevStudioState = {
        ...store,
        sprintConfig: nextFixie,
        mtbSprintConfig: nextMtb,
        sprintConfigs: prevMap,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        sprintConfig: nextFixie,
        mtbSprintConfig: nextMtb,
        sprintConfigs: prevMap,
        chassis: targetChassis,
      };
    });
  }

  public async deleteSprintConfigForFrame(
    frameKey: string,
    chassis: BikeCategory = 'fixie'
  ): Promise<{
    state: DevStudioState;
    sprintConfig: DevSprintRigConfig;
    mtbSprintConfig: DevSprintRigConfig;
    sprintConfigs: Record<string, DevSprintRigConfig>;
    chassis: BikeCategory;
  } | null> {
    const cleanFrameKey = typeof frameKey === 'string' ? frameKey.trim().slice(0, 120) : '';
    if (
      !cleanFrameKey ||
      cleanFrameKey === DEV_SPRINT_DEFAULT_FRAME_KEY ||
      cleanFrameKey === '__proto__' ||
      cleanFrameKey === 'constructor' ||
      cleanFrameKey === 'prototype'
    ) {
      return null;
    }
    const targetChassis: BikeCategory = chassis === 'mtb' ? 'mtb' : 'fixie';
    const nowIso = new Date().toISOString();
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextMap = normalizeDevSprintRigConfigsMap(store.sprintConfigs);
      delete nextMap[cleanFrameKey];
      const currentFixie = normalizeDevSprintRigConfig(store.sprintConfig);
      const currentMtb = normalizeDevSprintRigConfig(store.mtbSprintConfig);
      const nextState: DevStudioState = {
        ...store,
        sprintConfig: currentFixie,
        mtbSprintConfig: currentMtb,
        sprintConfigs: nextMap,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        sprintConfig: currentFixie,
        mtbSprintConfig: currentMtb,
        sprintConfigs: nextMap,
        chassis: targetChassis,
      };
    });
  }

  public async saveCharacterConfig(
    rawCfg: unknown,
    frameKey?: string | null
  ): Promise<{
    state: DevStudioState;
    characterConfig: DevCharacterRigConfig;
    characterConfigs: Record<string, DevCharacterRigConfig>;
  } | null> {
    if (!rawCfg || typeof rawCfg !== 'object') return null;
    const nowIso = new Date().toISOString();
    const normalized = normalizeDevCharacterRigConfig({
      ...(rawCfg as Partial<DevCharacterRigConfig>),
      updatedAt: nowIso,
    });
    const cleanFrameKey =
      typeof frameKey === 'string' && frameKey.trim() && frameKey.trim() !== DEV_CHARACTER_DEFAULT_FRAME_KEY
        ? frameKey.trim().slice(0, 120)
        : null;
    if (
      cleanFrameKey === '__proto__' ||
      cleanFrameKey === 'constructor' ||
      cleanFrameKey === 'prototype'
    ) {
      return null;
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const prevMap = normalizeDevCharacterRigConfigsMap(store.characterConfigs);
      if (cleanFrameKey) {
        const nextMap: Record<string, DevCharacterRigConfig> = {
          ...prevMap,
          [cleanFrameKey]: normalized,
        };
        const nextState: DevStudioState = {
          ...store,
          characterConfigs: nextMap,
          updatedAt: nowIso,
        };
        this.writeFileAtomic(nextState);
        return { state: nextState, characterConfig: normalized, characterConfigs: nextMap };
      }
      const nextState: DevStudioState = {
        ...store,
        characterConfig: normalized,
        characterConfigs: prevMap,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, characterConfig: normalized, characterConfigs: prevMap };
    });
  }

  public async deleteCharacterConfigForFrame(
    frameKey: string
  ): Promise<{
    state: DevStudioState;
    characterConfig: DevCharacterRigConfig;
    characterConfigs: Record<string, DevCharacterRigConfig>;
  } | null> {
    const cleanFrameKey = typeof frameKey === 'string' ? frameKey.trim().slice(0, 120) : '';
    if (!cleanFrameKey || cleanFrameKey === DEV_CHARACTER_DEFAULT_FRAME_KEY) return null;
    const nowIso = new Date().toISOString();
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextMap = normalizeDevCharacterRigConfigsMap(store.characterConfigs);
      delete nextMap[cleanFrameKey];
      const baseChar = normalizeDevCharacterRigConfig(store.characterConfig);
      const nextState: DevStudioState = {
        ...store,
        characterConfigs: nextMap,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, characterConfig: baseChar, characterConfigs: nextMap };
    });
  }

  public async saveCameraConfig(
    rawCfg: unknown
  ): Promise<{ state: DevStudioState; cameraConfig: DevCameraRigConfig } | null> {
    if (!rawCfg || typeof rawCfg !== 'object') return null;
    const nowIso = new Date().toISOString();
    const normalized = normalizeDevCameraRigConfig({
      ...(rawCfg as Partial<DevCameraRigConfig>),
      updatedAt: nowIso,
    });
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextState: DevStudioState = {
        ...store,
        cameraConfig: normalized,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, cameraConfig: normalized };
    });
  }

  public async saveBikeTune(
    rawTune: unknown
  ): Promise<{ state: DevStudioState; tune: DevBikeTuneSpec } | null> {
    const nowIso = new Date().toISOString();
    const normalized = normalizeDevBikeTuneSpec(rawTune);
    if (!normalized) return null;
    const finalTune: DevBikeTuneSpec = { ...normalized, updatedAt: nowIso };
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextTunes = {
        ...normalizeDevBikeTunesMap(store.bikeTunes),
        [finalTune.frameKey]: finalTune,
      };
      const nextState: DevStudioState = {
        ...store,
        bikeTunes: nextTunes,
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, tune: finalTune };
    });
  }

  public async applyAvailabilityUpdates(
    updates: Record<string, Partial<DevAudienceAvailability> | boolean>,
    viewerIsDev = false,
    pricingUpdates?: Record<string, unknown>,
    stockLimitUpdates?: Record<string, unknown>,
    resetStockClaimIds?: string[]
  ): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
    changedCount: number;
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const applied = applyAvailabilityBatch(
        store.availability,
        store.customBikes,
        updates,
        store.customWheelsets ?? [],
        store.customParts ?? []
      );
      let nextPricing = store.pricing ?? {};
      let nextCustomBikes = applied.customBikes;
      let nextCustomWheelsets = applied.customWheelsets;
      let nextCustomParts = applied.customParts;
      let nextStockOverrides = store.stockBikeOverrides;
      let changedCount = applied.changedCount;
      if (pricingUpdates && Object.keys(pricingUpdates).length > 0) {
        const priced = applyPricingBatch(
          nextPricing,
          nextCustomBikes,
          nextStockOverrides,
          pricingUpdates,
          nextCustomWheelsets,
          nextCustomParts
        );
        nextPricing = priced.pricing;
        nextCustomBikes = priced.customBikes;
        nextStockOverrides = priced.stockBikeOverrides;
        nextCustomWheelsets = priced.customWheelsets;
        nextCustomParts = priced.customParts;
        changedCount += priced.changedCount;
      }
      let nextStockLimits = normalizeStockLimitsMap(store.stockLimits);
      let nextStockClaimed = normalizeStockClaimedMap(store.stockClaimed);
      if (
        (stockLimitUpdates && Object.keys(stockLimitUpdates).length > 0) ||
        (Array.isArray(resetStockClaimIds) && resetStockClaimIds.length > 0)
      ) {
        const stocked = applyStockLimitsBatch(
          nextStockLimits,
          nextStockClaimed,
          stockLimitUpdates ?? {},
          resetStockClaimIds
        );
        nextStockLimits = stocked.stockLimits;
        nextStockClaimed = stocked.stockClaimed;
        changedCount += stocked.changedCount;
      }
      const nextState: DevStudioState = {
        ...store,
        availability: applied.availability,
        pricing: nextPricing,
        stockLimits: nextStockLimits,
        stockClaimed: nextStockClaimed,
        customBikes: nextCustomBikes,
        customWheelsets: nextCustomWheelsets,
        customParts: nextCustomParts,
        stockBikeOverrides: nextStockOverrides,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, viewerIsDev),
        changedCount,
      };
    });
  }

  public async claimLimitedItemStock(itemId: string): Promise<
    | {
        ok: true;
        isLimited: boolean;
        limit: number | null;
        claimed: number;
        state: DevStudioState;
        publicState: DevPublicState;
      }
    | {
        ok: false;
        error: string;
        limit: number;
        claimed: number;
      }
  > {
    return this.runSerialized(() => {
      const store = this.readStore();
      const stockLimits = normalizeStockLimitsMap(store.stockLimits);
      const stockClaimed = normalizeStockClaimedMap(store.stockClaimed);
      const info = getItemStockInfo(itemId, stockLimits, stockClaimed);
      if (!info.isLimited || info.limit === null) {
        return {
          ok: true,
          isLimited: false,
          limit: null,
          claimed: 0,
          state: store,
          publicState: toPublicDevState(store, false),
        };
      }
      if (info.claimed >= info.limit) {
        return {
          ok: false,
          error: `Sold out — all ${info.limit} limited units of this bike have been claimed.`,
          limit: info.limit,
          claimed: info.claimed,
        };
      }
      const nextClaimedCount = info.claimed + 1;
      const nextClaimed = {
        ...stockClaimed,
        [itemId]: nextClaimedCount,
      };
      const nextState: DevStudioState = {
        ...store,
        stockLimits,
        stockClaimed: nextClaimed,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        ok: true,
        isLimited: true,
        limit: info.limit,
        claimed: nextClaimedCount,
        state: nextState,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  public async applyPricingUpdates(
    updates: Record<string, unknown>,
    viewerIsDev = false
  ): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
    changedCount: number;
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const priced = applyPricingBatch(
        store.pricing ?? {},
        store.customBikes,
        store.stockBikeOverrides,
        updates,
        store.customWheelsets ?? [],
        store.customParts ?? []
      );
      const nextState: DevStudioState = {
        ...store,
        pricing: priced.pricing,
        customBikes: priced.customBikes,
        customWheelsets: priced.customWheelsets,
        customParts: priced.customParts,
        stockBikeOverrides: priced.stockBikeOverrides,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, viewerIsDev),
        changedCount: priced.changedCount,
      };
    });
  }

  public async publishVersion(input: {
    bumpType: 'major' | 'minor';
    title?: string;
    notes?: string[];
    author?: string;
  }): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
    release: DevVersionRelease;
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const bumpType = input.bumpType === 'major' ? 'major' : 'minor';
      const nextVersion = bumpSemverVersion(store.versionState.currentVersion, bumpType);
      const badge = formatVersionBadge(nextVersion);
      const nowIso = new Date().toISOString();
      const cleanedNotes = Array.isArray(input.notes)
        ? input.notes
            .map((n) => String(n || '').trim().slice(0, 240))
            .filter(Boolean)
            .slice(0, 25)
        : [];
      const release: DevVersionRelease = {
        id: `rel-${nextVersion}-${Date.now()}`,
        version: nextVersion,
        bumpType,
        title:
          (input.title || '').trim().slice(0, 100) ||
          `${badge} — ${bumpType === 'major' ? 'Major Update' : 'QoL / Patch Update'}`,
        notes:
          cleanedNotes.length > 0
            ? cleanedNotes
            : [
                bumpType === 'major'
                  ? 'Major feature & content update published via Developer Studio.'
                  : 'Quality-of-life tuning and balance update published via Developer Studio.',
              ],
        publishedAt: nowIso,
        author: (input.author || DEV_ACCOUNT_USERNAME).trim() || DEV_ACCOUNT_USERNAME,
      };

      const nextState: DevStudioState = {
        ...store,
        versionState: {
          currentVersion: nextVersion,
          releases: [release, ...store.versionState.releases],
        },
        updatedAt: nowIso,
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, false),
        release,
      };
    });
  }

  public async importStudioState(
    rawImport: unknown
  ): Promise<{ state: DevStudioState; publicState: DevPublicState } | null> {
    if (!rawImport || typeof rawImport !== 'object') return null;
    const parsed = rawImport as Partial<DevStudioState>;
    const defaults = createDefaultDevStudioState();

    return this.runSerialized(() => {
      const store = this.readStore();
      const seedAvailability: Record<string, DevAudienceAvailability> = {
        ...store.availability,
      };
      if (parsed.availability && typeof parsed.availability === 'object') {
        for (const [k, v] of Object.entries(parsed.availability)) {
          const fallback = defaults.availability[k]
            ? defaults.availability[k].players
            : !k.startsWith('bike:dev:');
          seedAvailability[k] = normalizeAudienceAvailability(v, fallback);
        }
      }

      const customBikes: DevCustomBikeSpec[] = [...store.customBikes];
      if (Array.isArray(parsed.customBikes)) {
        for (const b of parsed.customBikes) {
          const rawNorm = normalizeDevCustomBikeSpec(b);
          if (rawNorm) {
            const norm = this.externalizeLargeAssets(rawNorm);
            norm.isStockOverride = false;
            const bikeKey = `bike:dev:${norm.id}`;
            if (seedAvailability[bikeKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[bikeKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[bikeKey].dev || seedAvailability[bikeKey].players;
            }
            const idx = customBikes.findIndex((cb) => cb.id === norm.id);
            if (idx >= 0) {
              customBikes[idx] = norm;
            } else {
              customBikes.unshift(norm);
            }
          }
        }
      }

      const customWheelsets: DevCustomWheelsetSpec[] = [...(store.customWheelsets ?? [])];
      if (Array.isArray(parsed.customWheelsets)) {
        for (const w of parsed.customWheelsets) {
          const rawNorm = normalizeDevWheelsetSpec(w);
          if (rawNorm) {
            const norm = this.externalizeWheelsetAssets(rawNorm);
            const wsKey = getCustomWheelsetCatalogId(norm);
            if (seedAvailability[wsKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[wsKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[wsKey].dev || seedAvailability[wsKey].players;
            }
            const idx = customWheelsets.findIndex((cw) => cw.id === norm.id);
            if (idx >= 0) {
              customWheelsets[idx] = norm;
            } else {
              customWheelsets.unshift(norm);
            }
          }
        }
      }

      const customParts: DevCustomPartSpec[] = [...(store.customParts ?? [])];
      if (Array.isArray(parsed.customParts)) {
        for (const cp of parsed.customParts) {
          const rawNorm = normalizeDevCustomPartSpec(cp);
          if (rawNorm) {
            const norm = this.externalizeCustomPartAssets(rawNorm);
            const partKey = getCustomPartCatalogId(norm);
            if (seedAvailability[partKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[partKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[partKey].dev || seedAvailability[partKey].players;
            }
            const idx = customParts.findIndex((existing) => existing.id === norm.id);
            if (idx >= 0) {
              customParts[idx] = norm;
            } else {
              customParts.unshift(norm);
            }
          }
        }
      }

      const stockBikeOverrides = { ...store.stockBikeOverrides };
      const stockSeeds = getInGameStockBikeSeeds();
      const stockSeedIds = new Set(stockSeeds.map((s) => s.id));
      if (parsed.stockBikeOverrides && typeof parsed.stockBikeOverrides === 'object') {
        for (const [k, rawOv] of Object.entries(parsed.stockBikeOverrides)) {
          if (!stockSeedIds.has(k)) continue;
          const rawNorm = normalizeDevCustomBikeSpec(rawOv);
          if (rawNorm) {
            stockBikeOverrides[k] = createStockOverrideBikeSpec(k, this.externalizeLargeAssets(rawNorm));
          }
        }
      }

      const mapHdris: Partial<Record<MapId, DevMapHdriSpec>> = { ...(store.mapHdris ?? {}) };
      if (parsed.mapHdris && typeof parsed.mapHdris === 'object') {
        for (const [k, rawHdri] of Object.entries(parsed.mapHdris)) {
          const mapId = k as MapId;
          if (!VALID_DEV_MAP_IDS.has(mapId)) continue;
          const rawNorm = normalizeDevMapHdriSpec(rawHdri, mapId);
          if (rawNorm) {
            mapHdris[mapId] = this.externalizeLargeHdriAsset(rawNorm);
          }
        }
      }

      const rawVer = parsed.versionState;
      const versionState =
        rawVer && typeof rawVer === 'object' && typeof rawVer.currentVersion === 'string'
          ? {
              currentVersion: rawVer.currentVersion,
              releases:
                Array.isArray(rawVer.releases) && rawVer.releases.length > 0
                  ? rawVer.releases
                  : store.versionState.releases,
            }
          : store.versionState;

      const nextPricing: Record<string, number> = {
        ...(store.pricing ?? {}),
      };
      if (parsed.pricing && typeof parsed.pricing === 'object') {
        for (const [k, v] of Object.entries(parsed.pricing)) {
          if (typeof k === 'string' && !k.startsWith('feature:')) {
            nextPricing[k] = normalizeCatalogPrice(v, getDefaultCatalogPrice(k));
          }
        }
      }
      for (const cb of customBikes) {
        if (cb.price !== undefined) {
          nextPricing[`bike:dev:${cb.id}`] = normalizeCatalogPrice(cb.price, 0);
        }
      }
      for (const cw of customWheelsets) {
        if (cw.price !== undefined) {
          nextPricing[getCustomWheelsetCatalogId(cw)] = normalizeCatalogPrice(cw.price, 0);
        }
      }
      for (const cp of customParts) {
        if (cp.price !== undefined) {
          nextPricing[getCustomPartCatalogId(cp)] = normalizeCatalogPrice(cp.price, 0);
        }
      }
      for (const [stockId, ov] of Object.entries(stockBikeOverrides)) {
        if (ov.price !== undefined) {
          nextPricing[`bike:${stockId}`] = normalizeCatalogPrice(ov.price, 0);
        }
      }

      const mergedAccounts = mergeAccountBackupArrays(
        store.accounts ?? [],
        parsed.accounts,
        'import'
      );
      const sprintConfig = parsed.sprintConfig
        ? normalizeDevSprintRigConfig(parsed.sprintConfig)
        : normalizeDevSprintRigConfig(store.sprintConfig);
      const mtbSprintConfig = parsed.mtbSprintConfig
        ? normalizeDevSprintRigConfig(parsed.mtbSprintConfig)
        : normalizeDevSprintRigConfig(store.mtbSprintConfig);
      const importedSprintConfigsRaw =
        parsed.sprintConfigs ??
        (parsed.sprintConfig && typeof parsed.sprintConfig === 'object'
          ? (parsed.sprintConfig as { byBike?: Record<string, Partial<DevSprintRigConfig>> }).byBike
          : undefined);
      const sprintConfigs: Record<string, DevSprintRigConfig> = {
        ...normalizeDevSprintRigConfigsMap(store.sprintConfigs),
        ...normalizeDevSprintRigConfigsMap(importedSprintConfigsRaw),
      };
      const characterConfig = parsed.characterConfig
        ? normalizeDevCharacterRigConfig(parsed.characterConfig)
        : normalizeDevCharacterRigConfig(store.characterConfig);
      const importedCharConfigsRaw =
        parsed.characterConfigs ??
        (parsed.characterConfig && typeof parsed.characterConfig === 'object'
          ? (parsed.characterConfig as { byBike?: Record<string, Partial<DevCharacterRigConfig>> }).byBike
          : undefined);
      const characterConfigs: Record<string, DevCharacterRigConfig> = {
        ...normalizeDevCharacterRigConfigsMap(store.characterConfigs),
        ...normalizeDevCharacterRigConfigsMap(importedCharConfigsRaw),
      };
      const cameraConfig = parsed.cameraConfig
        ? normalizeDevCameraRigConfig(parsed.cameraConfig)
        : normalizeDevCameraRigConfig(store.cameraConfig);
      const bikeTunes: Record<string, DevBikeTuneSpec> = {
        ...normalizeDevBikeTunesMap(store.bikeTunes),
        ...normalizeDevBikeTunesMap(parsed.bikeTunes),
      };

      const customArtworks = [
        ...(Array.isArray(parsed.customArtworks)
          ? parsed.customArtworks
              .map((a) => normalizeDevArtworkSpec(a))
              .filter((a): a is DevArtworkSpec => a !== null)
              .map((a) => this.externalizeLargeArtworkAsset(a))
          : []),
        ...(store.customArtworks ?? []),
      ];
      const uniqueArtworksMap = new Map<string, DevArtworkSpec>();
      for (const art of customArtworks) {
        uniqueArtworksMap.set(art.id, art);
      }
      const finalCustomArtworks = Array.from(uniqueArtworksMap.values());

      const nextStockLimits = {
        ...normalizeStockLimitsMap(store.stockLimits),
        ...normalizeStockLimitsMap(parsed.stockLimits),
      };
      const nextStockClaimed = {
        ...normalizeStockClaimedMap(store.stockClaimed),
        ...normalizeStockClaimedMap(parsed.stockClaimed),
      };

      const autoRigCharacters = normalizeDevAutoRigCharactersList([
        ...(parsed.autoRigCharacters ?? []),
        ...(store.autoRigCharacters ?? []),
      ]).map((c) => this.externalizeAutoRigCharacterAssets(c));
      const typography = parsed.typography
        ? normalizeDevTypographyConfig(parsed.typography)
        : normalizeDevTypographyConfig(store.typography);
      const mapEarnings = {
        ...createDefaultDevMapEarningsMap(),
        ...normalizeDevMapEarningsMap(store.mapEarnings),
        ...normalizeDevMapEarningsMap(parsed.mapEarnings),
      };

      const nextState: DevStudioState = {
        version: typeof parsed.version === 'number' ? parsed.version : store.version,
        availability: seedAvailability,
        pricing: buildEffectivePricingMap({
          pricing: nextPricing,
          customBikes,
          customWheelsets,
          customParts,
          stockBikeOverrides,
        }),
        stockLimits: nextStockLimits,
        stockClaimed: nextStockClaimed,
        customBikes,
        customWheelsets,
        customParts,
        stockBikeOverrides,
        mapHdris,
        mapStudioScenes: parsed.mapStudioScenes ?? store.mapStudioScenes ?? {},
        mapStudioMeshes: parsed.mapStudioMeshes ?? store.mapStudioMeshes ?? [],
        mapStudioTextures: parsed.mapStudioTextures ?? store.mapStudioTextures ?? [],
        customArtworks: finalCustomArtworks,
        autoRigCharacters,
        typography,
        mapEarnings,
        sprintConfig,
        mtbSprintConfig,
        sprintConfigs,
        characterConfig,
        characterConfigs,
        cameraConfig,
        bikeTunes,
        versionState,
        ...(mergedAccounts.length > 0 ? { accounts: mergedAccounts } : {}),
        updatedAt: new Date().toISOString(),
      };

      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, true),
      };
    });
  }

  public async hydrateFromCloud(
    rawCloud: unknown,
    options: { forceReplace?: boolean } = {}
  ): Promise<{
    hydrated: boolean;
    state: DevStudioState;
    publicState: DevPublicState;
  }> {
    if (!rawCloud || typeof rawCloud !== 'object') {
      const curr = this.readStore();
      return { hydrated: false, state: curr, publicState: toPublicDevState(curr, true) };
    }
    const parsed = rawCloud as Partial<DevStudioState>;
    const defaults = createDefaultDevStudioState();

    return this.runSerialized(() => {
      const store = this.readStore();
      const storeTs = Date.parse(store.updatedAt || '') || 0;
      const incomingTs = Date.parse(String(parsed.updatedAt || '')) || 0;

      const storeIsFreshDefault =
        store.customBikes.length === 0 &&
        (store.customWheelsets?.length ?? 0) === 0 &&
        (store.customParts?.length ?? 0) === 0 &&
        Object.keys(store.stockBikeOverrides ?? {}).length === 0 &&
        Object.keys(store.mapHdris ?? {}).length === 0 &&
        (store.customArtworks?.length ?? 0) === 0 &&
        (store.versionState?.releases?.length ?? 0) <= 1;

      const incomingHasAssets =
        (Array.isArray(parsed.customBikes) && parsed.customBikes.length > 0) ||
        (Array.isArray(parsed.customWheelsets) && parsed.customWheelsets.length > 0) ||
        (Array.isArray(parsed.customParts) && parsed.customParts.length > 0) ||
        (parsed.stockBikeOverrides && Object.keys(parsed.stockBikeOverrides).length > 0) ||
        (parsed.mapHdris && Object.keys(parsed.mapHdris).length > 0) ||
        (Array.isArray(parsed.customArtworks) && parsed.customArtworks.length > 0) ||
        (parsed.bikeTunes && Object.keys(parsed.bikeTunes).length > 0) ||
        (parsed.characterConfigs && Object.keys(parsed.characterConfigs).length > 0) ||
        (parsed.sprintConfigs && Object.keys(parsed.sprintConfigs).length > 0) ||
        Boolean(
          parsed.sprintConfig &&
            typeof parsed.sprintConfig === 'object' &&
            (parsed.sprintConfig as unknown as Record<string, unknown>).byBike &&
            typeof (parsed.sprintConfig as unknown as Record<string, unknown>).byBike === 'object' &&
            Object.keys((parsed.sprintConfig as unknown as { byBike: Record<string, unknown> }).byBike).length > 0
        );

      const shouldHydrate =
        Boolean(options.forceReplace) ||
        (storeIsFreshDefault && Boolean(incomingHasAssets)) ||
        incomingTs > storeTs + 1000;

      if (!shouldHydrate) {
        return {
          hydrated: false,
          state: store,
          publicState: toPublicDevState(store, true),
        };
      }

      const seedAvailability: Record<string, DevAudienceAvailability> = {
        ...defaults.availability,
      };
      if (parsed.availability && typeof parsed.availability === 'object') {
        for (const [k, v] of Object.entries(parsed.availability)) {
          const fallback = defaults.availability[k]
            ? defaults.availability[k].players
            : !k.startsWith('bike:dev:');
          seedAvailability[k] = normalizeAudienceAvailability(v, fallback);
        }
      }

      const customBikes: DevCustomBikeSpec[] = [];
      if (Array.isArray(parsed.customBikes)) {
        for (const b of parsed.customBikes) {
          const rawNorm = normalizeDevCustomBikeSpec(b);
          if (rawNorm) {
            const norm = this.externalizeLargeAssets(rawNorm);
            norm.isStockOverride = false;
            const bikeKey = `bike:dev:${norm.id}`;
            if (seedAvailability[bikeKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[bikeKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[bikeKey].dev || seedAvailability[bikeKey].players;
            }
            customBikes.push(norm);
          }
        }
      }

      const customWheelsets: DevCustomWheelsetSpec[] = [];
      if (Array.isArray(parsed.customWheelsets)) {
        for (const w of parsed.customWheelsets) {
          const rawNorm = normalizeDevWheelsetSpec(w);
          if (rawNorm) {
            const norm = this.externalizeWheelsetAssets(rawNorm);
            const wsKey = getCustomWheelsetCatalogId(norm);
            if (seedAvailability[wsKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[wsKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[wsKey].dev || seedAvailability[wsKey].players;
            }
            customWheelsets.push(norm);
          }
        }
      }

      const customParts: DevCustomPartSpec[] = [];
      if (Array.isArray(parsed.customParts)) {
        for (const cp of parsed.customParts) {
          const rawNorm = normalizeDevCustomPartSpec(cp);
          if (rawNorm) {
            const norm = this.externalizeCustomPartAssets(rawNorm);
            const partKey = getCustomPartCatalogId(norm);
            if (seedAvailability[partKey] === undefined) {
              const boolVal = Boolean(norm.available);
              seedAvailability[partKey] = { dev: boolVal, players: boolVal };
            } else {
              norm.available =
                seedAvailability[partKey].dev || seedAvailability[partKey].players;
            }
            customParts.push(norm);
          }
        }
      }

      const stockBikeOverrides: Record<string, DevCustomBikeSpec> = {};
      const stockSeeds = getInGameStockBikeSeeds();
      const stockSeedIds = new Set(stockSeeds.map((s) => s.id));
      if (parsed.stockBikeOverrides && typeof parsed.stockBikeOverrides === 'object') {
        for (const [k, rawOv] of Object.entries(parsed.stockBikeOverrides)) {
          if (!stockSeedIds.has(k)) continue;
          const rawNorm = normalizeDevCustomBikeSpec(rawOv);
          if (rawNorm) {
            stockBikeOverrides[k] = createStockOverrideBikeSpec(
              k,
              this.externalizeLargeAssets(rawNorm)
            );
          }
        }
      }

      const mapHdris: Partial<Record<MapId, DevMapHdriSpec>> = {};
      if (parsed.mapHdris && typeof parsed.mapHdris === 'object') {
        for (const [k, rawHdri] of Object.entries(parsed.mapHdris)) {
          const mapId = k as MapId;
          if (!VALID_DEV_MAP_IDS.has(mapId)) continue;
          const rawNorm = normalizeDevMapHdriSpec(rawHdri, mapId);
          if (rawNorm) {
            mapHdris[mapId] = this.externalizeLargeHdriAsset(rawNorm);
          }
        }
      }

      const rawVer = parsed.versionState;
      const versionState =
        rawVer && typeof rawVer === 'object' && typeof rawVer.currentVersion === 'string'
          ? {
              currentVersion: rawVer.currentVersion,
              releases:
                Array.isArray(rawVer.releases) && rawVer.releases.length > 0
                  ? rawVer.releases
                  : defaults.versionState.releases,
            }
          : store.versionState;

      const nextPricing: Record<string, number> = { ...defaults.pricing };
      if (parsed.pricing && typeof parsed.pricing === 'object') {
        for (const [k, v] of Object.entries(parsed.pricing)) {
          if (typeof k === 'string' && !k.startsWith('feature:')) {
            nextPricing[k] = normalizeCatalogPrice(v, getDefaultCatalogPrice(k));
          }
        }
      }

      const mergedAccounts = mergeAccountBackupArrays(
        store.accounts ?? [],
        parsed.accounts,
        'import'
      );

      const nextStockLimits = normalizeStockLimitsMap(parsed.stockLimits);
      const nextStockClaimed = normalizeStockClaimedMap(parsed.stockClaimed);
      const existingClaimed = normalizeStockClaimedMap(store.stockClaimed);
      for (const [k, v] of Object.entries(existingClaimed)) {
        nextStockClaimed[k] = Math.max(nextStockClaimed[k] ?? 0, v);
      }

      const customArtworks = Array.isArray(parsed.customArtworks)
        ? parsed.customArtworks
            .map((a) => normalizeDevArtworkSpec(a))
            .filter((a): a is DevArtworkSpec => a !== null)
            .map((a) => this.externalizeLargeArtworkAsset(a))
        : [];

      const nextState: DevStudioState = {
        version: typeof parsed.version === 'number' ? parsed.version : store.version,
        availability: seedAvailability,
        pricing: buildEffectivePricingMap({
          pricing: nextPricing,
          customBikes,
          customWheelsets,
          customParts,
          stockBikeOverrides,
        }),
        stockLimits: nextStockLimits,
        stockClaimed: nextStockClaimed,
        customBikes,
        customWheelsets,
        customParts,
        stockBikeOverrides,
        mapHdris,
        mapStudioScenes: parsed.mapStudioScenes ?? store.mapStudioScenes ?? {},
        mapStudioMeshes: parsed.mapStudioMeshes ?? store.mapStudioMeshes ?? [],
        mapStudioTextures: parsed.mapStudioTextures ?? store.mapStudioTextures ?? [],
        customArtworks,
        autoRigCharacters: normalizeDevAutoRigCharactersList(parsed.autoRigCharacters).map((c) =>
          this.externalizeAutoRigCharacterAssets(c)
        ),
        typography: normalizeDevTypographyConfig(parsed.typography),
        mapEarnings: {
          ...createDefaultDevMapEarningsMap(),
          ...normalizeDevMapEarningsMap(parsed.mapEarnings),
        },
        sprintConfig: parsed.sprintConfig
          ? normalizeDevSprintRigConfig(parsed.sprintConfig)
          : normalizeDevSprintRigConfig(store.sprintConfig),
        mtbSprintConfig: parsed.mtbSprintConfig
          ? normalizeDevSprintRigConfig(parsed.mtbSprintConfig)
          : normalizeDevSprintRigConfig(store.mtbSprintConfig),
        sprintConfigs: normalizeDevSprintRigConfigsMap(
          parsed.sprintConfigs ??
            (parsed.sprintConfig && typeof parsed.sprintConfig === 'object'
              ? (parsed.sprintConfig as { byBike?: Record<string, Partial<DevSprintRigConfig>> }).byBike
              : undefined)
        ),
        characterConfig: parsed.characterConfig
          ? normalizeDevCharacterRigConfig(parsed.characterConfig)
          : normalizeDevCharacterRigConfig(store.characterConfig),
        characterConfigs: normalizeDevCharacterRigConfigsMap(
          parsed.characterConfigs ??
            (parsed.characterConfig && typeof parsed.characterConfig === 'object'
              ? (parsed.characterConfig as { byBike?: Record<string, Partial<DevCharacterRigConfig>> }).byBike
              : undefined)
        ),
        cameraConfig: parsed.cameraConfig
          ? normalizeDevCameraRigConfig(parsed.cameraConfig)
          : normalizeDevCameraRigConfig(store.cameraConfig),
        bikeTunes: normalizeDevBikeTunesMap(parsed.bikeTunes),
        versionState,
        ...(mergedAccounts.length > 0 ? { accounts: mergedAccounts } : {}),
        updatedAt:
          typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
            ? parsed.updatedAt
            : new Date().toISOString(),
      };

      this.writeFileAtomic(nextState);
      return {
        hydrated: true,
        state: nextState,
        publicState: toPublicDevState(nextState, true),
      };
    });
  }

  public async saveCustomArtwork(
    rawArtwork: unknown
  ): Promise<{ state: DevStudioState; artwork: DevArtworkSpec } | null> {
    const rawNorm = normalizeDevArtworkSpec(rawArtwork);
    if (!rawNorm) return null;
    const normalized = this.externalizeLargeArtworkAsset(rawNorm);
    return this.runSerialized(() => {
      const store = this.readStore();
      const list = store.customArtworks ?? [];
      const idx = list.findIndex((a) => a.id === normalized.id);
      const nextList = [...list];
      if (idx >= 0) {
        nextList[idx] = normalized;
      } else {
        nextList.unshift(normalized);
      }
      const nextState: DevStudioState = {
        ...store,
        customArtworks: nextList,
        updatedAt: normalized.createdAt,
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, artwork: normalized };
    });
  }

  public async saveCustomArtworksBatch(
    rawArtworks: unknown[]
  ): Promise<{ state: DevStudioState; artworks: DevArtworkSpec[] }> {
    const prepared: DevArtworkSpec[] = [];
    for (const item of rawArtworks) {
      const norm = normalizeDevArtworkSpec(item);
      if (norm) {
        prepared.push(this.externalizeLargeArtworkAsset(norm));
      }
    }
    if (prepared.length === 0) {
      return { state: this.readStore(), artworks: [] };
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextList = [...(store.customArtworks ?? [])];
      for (let i = prepared.length - 1; i >= 0; i--) {
        const art = prepared[i];
        const idx = nextList.findIndex((a) => a.id === art.id);
        if (idx >= 0) {
          nextList[idx] = art;
        } else {
          nextList.unshift(art);
        }
      }
      const nextState: DevStudioState = {
        ...store,
        customArtworks: nextList,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return { state: nextState, artworks: prepared };
    });
  }

  public async deleteCustomArtwork(artworkId: string): Promise<DevStudioState> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextList = (store.customArtworks ?? []).filter((a) => a.id !== artworkId);
      const nextState: DevStudioState = {
        ...store,
        customArtworks: nextList,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return nextState;
    });
  }

  public async saveMapStudioData(input: {
    mapId?: MapId;
    scene?: MapStudioScene;
    mapStudioMeshes?: MapStudioMeshAsset[];
    mapStudioTextures?: MapStudioTextureAsset[];
  }): Promise<{ state: DevStudioState; publicState: DevPublicState }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextScenes: Partial<Record<MapId, MapStudioScene>> = {
        ...(store.mapStudioScenes ?? {}),
      };
      if (input.scene) {
        const targetMap = (input.mapId ?? input.scene.mapId ?? 'swiss-alps') as MapId;
        if (VALID_DEV_MAP_IDS.has(targetMap)) {
          nextScenes[targetMap] = normalizeMapStudioScene(input.scene, targetMap);
        }
      }
      const nextState: DevStudioState = {
        ...store,
        mapStudioScenes: nextScenes,
        mapStudioMeshes: Array.isArray(input.mapStudioMeshes)
          ? input.mapStudioMeshes
          : store.mapStudioMeshes ?? [],
        mapStudioTextures: Array.isArray(input.mapStudioTextures)
          ? input.mapStudioTextures
          : store.mapStudioTextures ?? [],
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  public async saveAutoRigCharacter(rawChar: unknown): Promise<{
    state: DevStudioState;
    character: DevAutoRigCharacterSpec;
    publicState: DevPublicState;
  } | null> {
    const rawNorm = normalizeDevAutoRigCharacterSpec(rawChar);
    if (!rawNorm) return null;
    const savedChar = this.externalizeAutoRigCharacterAssets({
      ...rawNorm,
      updatedAt: new Date().toISOString(),
    });
    return this.runSerialized(() => {
      const store = this.readStore();
      const prev = normalizeDevAutoRigCharactersList(store.autoRigCharacters);
      const idx = prev.findIndex((c) => c.id === savedChar.id);
      const nextList = [...prev];
      if (idx >= 0) nextList[idx] = savedChar;
      else nextList.unshift(savedChar);
      const nextState: DevStudioState = {
        ...store,
        autoRigCharacters: nextList,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        character: savedChar,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  public async deleteAutoRigCharacter(charId: string): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextList = normalizeDevAutoRigCharactersList(store.autoRigCharacters).filter(
        (c) => c.id !== charId
      );
      const nextState: DevStudioState = {
        ...store,
        autoRigCharacters: nextList,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  public async saveTypography(rawTypography: unknown): Promise<{
    state: DevStudioState;
    typography: DevTypographyConfig;
    publicState: DevPublicState;
  }> {
    const normalized = normalizeDevTypographyConfig(rawTypography);
    const savedTypo: DevTypographyConfig = {
      ...normalized,
      updatedAt: new Date().toISOString(),
    };
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextState: DevStudioState = {
        ...store,
        typography: savedTypo,
        updatedAt: savedTypo.updatedAt,
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        typography: savedTypo,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  public async saveMapEarnings(rawEarnings: unknown): Promise<{
    state: DevStudioState;
    mapEarnings: DevMapEarningsMap;
    publicState: DevPublicState;
  }> {
    const normalized = normalizeDevMapEarningsMap(rawEarnings);
    return this.runSerialized(() => {
      const store = this.readStore();
      const nextMapEarnings: DevMapEarningsMap = {
        ...createDefaultDevMapEarningsMap(),
        ...normalizeDevMapEarningsMap(store.mapEarnings),
        ...normalized,
      };
      const nextState: DevStudioState = {
        ...store,
        mapEarnings: nextMapEarnings,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        mapEarnings: nextMapEarnings,
        publicState: toPublicDevState(nextState, false),
      };
    });
  }

  private inlinePartPayloadForExport(part: DevImportedPartSpec): DevImportedPartSpec {
    if (part.payloadData && part.payloadData.trim().length > 0) {
      return part;
    }
    if (!part.payloadUrl || !part.payloadUrl.startsWith('/api/dev/assets/')) {
      return part;
    }
    const filename = path.basename(part.payloadUrl);
    if (!filename || filename.startsWith('.')) return part;
    const targetPath = path.join(this.getAssetsDir(), filename);
    if (!fs.existsSync(targetPath)) return part;
    try {
      const ext = part.format === 'obj' ? 'obj' : part.format === 'gltf' ? 'gltf' : 'glb';
      if (ext === 'glb') {
        const b64 = fs.readFileSync(targetPath).toString('base64');
        return { ...part, payloadData: b64 };
      }
      const text = fs.readFileSync(targetPath, 'utf8');
      return { ...part, payloadData: text };
    } catch {
      return part;
    }
  }

  private inlineHdriPayloadForExport(hdri: DevMapHdriSpec): DevMapHdriSpec {
    if (hdri.payloadData && hdri.payloadData.trim().length > 0) {
      return hdri;
    }
    if (!hdri.payloadUrl || !hdri.payloadUrl.startsWith('/api/dev/assets/')) {
      return hdri;
    }
    const filename = path.basename(hdri.payloadUrl);
    if (!filename || filename.startsWith('.')) return hdri;
    const targetPath = path.join(this.getAssetsDir(), filename);
    if (!fs.existsSync(targetPath)) return hdri;
    try {
      const b64 = fs.readFileSync(targetPath).toString('base64');
      return { ...hdri, payloadData: b64 };
    } catch {
      return hdri;
    }
  }

  private inlineArtworkForExport(artwork: DevArtworkSpec): DevArtworkSpec {
    if (!artwork.path || !artwork.path.startsWith('/api/dev/assets/')) {
      return artwork;
    }
    const filename = path.basename(artwork.path);
    if (!filename || filename.startsWith('.')) return artwork;
    const targetPath = path.join(this.getAssetsDir(), filename);
    if (!fs.existsSync(targetPath)) return artwork;
    try {
      const ext = path.extname(filename).toLowerCase();
      const mime =
        ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
          ? 'image/gif'
          : ext === '.svg'
          ? 'image/svg+xml'
          : 'image/png';
      const b64 = fs.readFileSync(targetPath).toString('base64');
      return { ...artwork, path: `data:${mime};base64,${b64}` };
    } catch {
      return artwork;
    }
  }

  public async resetAllUploadedMeshes(): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
    removedFiles: number;
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const assetsDir = this.getAssetsDir();
      let removedFiles = 0;
      if (fs.existsSync(assetsDir)) {
        for (const entry of fs.readdirSync(assetsDir)) {
          const full = path.join(assetsDir, entry);
          try {
            if (fs.statSync(full).isFile()) {
              fs.unlinkSync(full);
              removedFiles += 1;
            }
          } catch {
            // ignore individual unlink error
          }
        }
      }
      const nextState: DevStudioState = {
        ...store,
        customBikes: [],
        customWheelsets: [],
        customParts: [],
        stockBikeOverrides: {},
        mapHdris: {},
        customArtworks: [],
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, false),
        removedFiles,
      };
    });
  }

  public exportUploadedMeshesBundle(): {
    exportedAt: string;
    bundleType: 'brakeless-uploaded-meshes';
    customBikes: DevCustomBikeSpec[];
    stockBikeOverrides: Record<string, DevCustomBikeSpec>;
    customWheelsets: DevCustomWheelsetSpec[];
    customParts: DevCustomPartSpec[];
    mapHdris: Partial<Record<string, DevMapHdriSpec>>;
    customArtworks: DevArtworkSpec[];
  } {
    const store = this.readStore();
    const inlineBike = (b: DevCustomBikeSpec): DevCustomBikeSpec => ({
      ...b,
      importedParts: (b.importedParts ?? []).map((p) => this.inlinePartPayloadForExport(p)),
    });
    const customBikes = (store.customBikes ?? []).map(inlineBike);
    const stockBikeOverrides: Record<string, DevCustomBikeSpec> = {};
    for (const [k, v] of Object.entries(store.stockBikeOverrides ?? {})) {
      stockBikeOverrides[k] = inlineBike(v);
    }
    const customWheelsets = (store.customWheelsets ?? []).map((ws) => ({
      ...ws,
      frontWheelPart: ws.frontWheelPart ? this.inlinePartPayloadForExport(ws.frontWheelPart) : null,
      rearWheelPart: ws.rearWheelPart ? this.inlinePartPayloadForExport(ws.rearWheelPart) : null,
    }));
    const customParts = (store.customParts ?? []).map((cp) => ({
      ...cp,
      part: this.inlinePartPayloadForExport(cp.part),
    }));
    const mapHdris: Partial<Record<string, DevMapHdriSpec>> = {};
    for (const [mapId, hdri] of Object.entries(store.mapHdris ?? {})) {
      if (hdri) {
        mapHdris[mapId] = this.inlineHdriPayloadForExport(hdri);
      }
    }
    const customArtworks = (store.customArtworks ?? []).map((a) => this.inlineArtworkForExport(a));
    return {
      exportedAt: new Date().toISOString(),
      bundleType: 'brakeless-uploaded-meshes',
      customBikes,
      stockBikeOverrides,
      customWheelsets,
      customParts,
      mapHdris,
      customArtworks,
    };
  }

  public async importUploadedMeshesBundle(raw: unknown): Promise<{
    state: DevStudioState;
    publicState: DevPublicState;
    importedBikes: number;
    importedWheelsets: number;
    importedParts: number;
  }> {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid uploaded meshes JSON bundle.');
    }
    const rec = raw as Record<string, unknown>;
    return this.runSerialized(() => {
      const store = this.readStore();
      const customBikes: DevCustomBikeSpec[] = Array.isArray(rec.customBikes)
        ? rec.customBikes
            .map((b) => normalizeDevCustomBikeSpec(b))
            .filter((b): b is DevCustomBikeSpec => Boolean(b))
            .map((b) => this.externalizeLargeAssets(b))
        : store.customBikes;

      const stockBikeOverrides: Record<string, DevCustomBikeSpec> =
        rec.stockBikeOverrides && typeof rec.stockBikeOverrides === 'object'
          ? (() => {
              const out: Record<string, DevCustomBikeSpec> = {};
              for (const [k, v] of Object.entries(rec.stockBikeOverrides as Record<string, unknown>)) {
                const norm = normalizeDevCustomBikeSpec(v);
                if (norm) {
                  out[k] = createStockOverrideBikeSpec(k, this.externalizeLargeAssets(norm));
                }
              }
              return out;
            })()
          : store.stockBikeOverrides;

      const customWheelsets: DevCustomWheelsetSpec[] = Array.isArray(rec.customWheelsets)
        ? rec.customWheelsets
            .map((ws) => normalizeDevWheelsetSpec(ws))
            .filter((ws): ws is DevCustomWheelsetSpec => Boolean(ws))
            .map((ws) => this.externalizeWheelsetAssets(ws))
        : store.customWheelsets;

      const customParts: DevCustomPartSpec[] = Array.isArray(rec.customParts)
        ? rec.customParts
            .map((cp) => normalizeDevCustomPartSpec(cp))
            .filter((cp): cp is DevCustomPartSpec => Boolean(cp))
            .map((cp) => this.externalizeCustomPartAssets(cp))
        : store.customParts;

      const mapHdris: DevStudioState['mapHdris'] =
        rec.mapHdris && typeof rec.mapHdris === 'object'
          ? (() => {
              const out: DevStudioState['mapHdris'] = {};
              for (const [mapId, val] of Object.entries(rec.mapHdris as Record<string, unknown>)) {
                if (!VALID_DEV_MAP_IDS.has(mapId as (typeof VALID_DEV_MAP_IDS extends Set<infer U> ? U : never))) {
                  continue;
                }
                const norm = normalizeDevMapHdriSpec(val);
                if (norm) {
                  out[norm.mapId] = this.externalizeLargeHdriAsset(norm);
                }
              }
              return out;
            })()
          : store.mapHdris;

      const customArtworks: DevArtworkSpec[] = Array.isArray(rec.customArtworks)
        ? rec.customArtworks
            .map((a) => normalizeDevArtworkSpec(a))
            .filter((a): a is DevArtworkSpec => Boolean(a))
            .map((a) => this.externalizeLargeArtworkAsset(a))
        : store.customArtworks;

      const nextState: DevStudioState = {
        ...store,
        customBikes,
        stockBikeOverrides,
        customWheelsets,
        customParts,
        mapHdris,
        customArtworks,
        updatedAt: new Date().toISOString(),
      };
      this.writeFileAtomic(nextState);
      return {
        state: nextState,
        publicState: toPublicDevState(nextState, false),
        importedBikes: customBikes.length,
        importedWheelsets: customWheelsets.length,
        importedParts: customParts.length,
      };
    });
  }
}
