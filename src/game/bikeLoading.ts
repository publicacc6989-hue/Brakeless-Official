import {
  getCachedCockpitModel,
  isStockHandlebarModelId,
  loadCockpitModel,
  onCockpitModelReady,
  type CockpitModelId,
} from './cockpitModels';
import {
  getCachedJayJoGlb,
  getJayJoGlbLoadProgress,
  loadJayJoGlb,
  onJayJoGlbProgress,
  onJayJoGlbReady,
} from './jayjoCharacterGlb';
import {
  getActiveDevBikeForConfig,
  getCachedDevImportedPart,
  getDevImportedPartLoadError,
  isDevImportedPartAttemptable,
  onDevCustomModelReady,
  preloadDevImportedPart,
  resolveRequiredDevMeshPartsForConfig,
} from './devCustomModels';
import {
  getCachedMtbForkGlb,
  getCachedNandorFrameGlb,
  loadMtbForkGlb,
  loadNandorFrameGlb,
  onMtbForkGlbReady,
  onNandorFrameGlbReady,
} from './mtbModels';
import {
  getCachedTsunamiSnm100Glb,
  loadTsunamiSnm100Glb,
  onTsunamiGlbReady,
} from './tsunamiGlb';
import {
  ALL_MTB_FRAMESETS,
  BikeConfig,
  type CharacterVariantId,
  FRAMESETS,
  HANDLEBARS,
  MTB_FORKS,
  MtbForkId,
  getCharacterVariantOption,
  normalizeCharacterVariantId,
} from './types';

export interface BikeAssetCheckItem {
  id: string;
  label: string;
  kind: 'frame' | 'fork' | 'wheel' | 'cockpit' | 'part' | 'character';
  loaded: boolean;
  failed?: boolean;
  error?: string;
}

export interface BikeAssetCacheStatus {
  tsunamiGlbLoaded: boolean;
  nandorGlbLoaded: boolean;
  jayjoGlbLoaded?: boolean;
  mtbForkLoaded: Partial<Record<MtbForkId, boolean>>;
  cockpitLoaded: Partial<Record<CockpitModelId, boolean>>;
  customMeshItems?: BikeAssetCheckItem[];
  customFrameName?: string | null;
}

export interface BikeAssetLoadingSnapshot {
  ready: boolean;
  progress01: number;
  loadedCount: number;
  totalCount: number;
  categoryLabel: string;
  frameLabel: string;
  forkLabel: string | null;
  characterVariantId: CharacterVariantId;
  characterLabel: string;
  characterLoadingOnly: boolean;
  hasCustomMeshes: boolean;
  hasFailedItems: boolean;
  failedMessage: string | null;
  characterProgress01: number;
  characterStatus: string;
  pendingLabel: string;
  items: BikeAssetCheckItem[];
}

export function resolveRequiredCockpitModelIds(
  config: BikeConfig,
  customHandlebarBaseId?: string | null
): CockpitModelId[] {
  const ids: CockpitModelId[] = [];
  if (!config.stem?.startsWith('custom:')) {
    ids.push('stem-1');
  }
  if (config.category === 'fixie') {
    if (
      config.handlebar !== 'custom' &&
      !config.handlebar.startsWith('custom:') &&
      isStockHandlebarModelId(config.handlebar)
    ) {
      ids.push(config.handlebar);
    } else if (config.handlebar === 'custom') {
      const baseId = customHandlebarBaseId ?? 'dropbar-2-velobike-skat';
      if (!baseId.startsWith('mtb-')) {
        ids.push(isStockHandlebarModelId(baseId) ? baseId : 'dropbar-2-velobike-skat');
      }
    }
  } else if (
    config.mtbHandlebar === 'custom' &&
    customHandlebarBaseId &&
    !customHandlebarBaseId.startsWith('mtb-')
  ) {
    ids.push(
      isStockHandlebarModelId(customHandlebarBaseId)
        ? customHandlebarBaseId
        : 'dropbar-2-velobike-skat'
    );
  }
  return Array.from(new Set(ids));
}

function getCockpitLabel(id: CockpitModelId): string {
  if (id === 'stem-1') return 'Track Stem (OBJ)';
  const hb = HANDLEBARS.find((h) => h.id === id);
  return hb ? `${hb.name} (${hb.format.toUpperCase()})` : id;
}

export function evaluateBikeAssetLoading(
  config: BikeConfig,
  cache: BikeAssetCacheStatus,
  customHandlebarBaseId?: string | null
): BikeAssetLoadingSnapshot {
  const items: BikeAssetCheckItem[] = [];
  const isMtb = config.category === 'mtb';
  const charVariant = normalizeCharacterVariantId(config.rider?.characterVariant);
  const charOption = getCharacterVariantOption(charVariant);

  let frameLabel = 'Custom 3D Frame';
  let forkLabel: string | null = null;

  if (isMtb) {
    const mtbFrameMeta = ALL_MTB_FRAMESETS.find((f) => f.id === config.mtbFrameset);
    frameLabel = cache.customFrameName || mtbFrameMeta?.name || 'MTB Crit Frame';
    const isCustomFork = config.mtbFork.startsWith('custom:');
    const forkMeta = MTB_FORKS.find((f) => f.id === config.mtbFork);
    forkLabel = isCustomFork ? 'Custom 3D Fork' : forkMeta?.name ?? 'Rigid Fork';

    if (!config.devBikeId && config.mtbFrameset === 'elves-nandor') {
      items.push({
        id: 'nandor-frame',
        label: `${frameLabel} (GLB)`,
        kind: 'frame',
        loaded: Boolean(cache.nandorGlbLoaded),
      });
    }
    if (!isCustomFork) {
      items.push({
        id: `mtb-fork:${config.mtbFork}`,
        label: `${forkLabel} (GLB)`,
        kind: 'fork',
        loaded: Boolean(cache.mtbForkLoaded[config.mtbFork]),
      });
    }
  } else {
    const fixieFrameMeta = FRAMESETS.find((f) => f.id === config.frameset);
    frameLabel =
      cache.customFrameName ||
      (config.frameset === 'custom'
        ? 'Custom 3D Frame'
        : fixieFrameMeta?.name ?? 'Tsunami SNM100');

    if (!config.devBikeId && config.frameset === 'tsunami-snm100') {
      forkLabel = 'Tsunami Carbon Fork';
      items.push({
        id: 'tsunami-snm100',
        label: 'Tsunami SNM100 Frame & Fork (GLB)',
        kind: 'frame',
        loaded: Boolean(cache.tsunamiGlbLoaded),
      });
    }
  }

  const customMeshItems = cache.customMeshItems ?? [];
  for (const cm of customMeshItems) {
    items.push(cm);
  }

  const cockpitIds = resolveRequiredCockpitModelIds(config, customHandlebarBaseId);
  for (const id of cockpitIds) {
    items.push({
      id: `cockpit:${id}`,
      label: getCockpitLabel(id),
      kind: 'cockpit',
      loaded: Boolean(cache.cockpitLoaded[id]),
    });
  }

  if (cache.jayjoGlbLoaded !== undefined) {
    items.push({
      id: 'jayjo-character',
      label: `${charOption.name} Rider Rig (GLB)`,
      kind: 'character',
      loaded: Boolean(cache.jayjoGlbLoaded),
    });
  }

  const totalCount = items.length;
  const loadedCount = items.filter((item) => item.loaded).length;
  const pendingItems = items.filter((item) => !item.loaded);
  const failedItems = pendingItems.filter((item) => item.failed);
  const activeLoadingItems = pendingItems.filter((item) => !item.failed);
  const hasFailedItems = failedItems.length > 0;
  const failedMessage = hasFailedItems
    ? failedItems[0].error || `Failed to load ${failedItems[0].label}`
    : null;
  const ready = totalCount === 0 || pendingItems.length === 0;
  const progress01 = totalCount === 0 ? 1 : loadedCount / totalCount;
  const hasCustomMeshes = customMeshItems.some((item) => !item.loaded);
  const characterLoadingOnly =
    pendingItems.length === 1 && pendingItems[0].kind === 'character';
  const firstPending = activeLoadingItems[0] ?? failedItems[0];
  const pendingLabel = firstPending
    ? firstPending.failed
      ? firstPending.error || `Failed to load ${firstPending.label}`
      : `Loading ${firstPending.label}…`
    : `${frameLabel} ready`;

  return {
    ready,
    progress01,
    loadedCount,
    totalCount,
    categoryLabel: isMtb ? 'MTB CRIT 1×9' : 'FIXIE TRACK',
    frameLabel,
    forkLabel,
    characterVariantId: charVariant,
    characterLabel: charOption.name,
    characterLoadingOnly,
    hasCustomMeshes,
    hasFailedItems,
    failedMessage,
    characterProgress01: cache.jayjoGlbLoaded ? 1 : 0,
    characterStatus: cache.jayjoGlbLoaded ? 'Ready' : `Loading ${charOption.name} Rider Rig…`,
    pendingLabel,
    items,
  };
}

export function getLiveBikeCacheStatus(
  config: BikeConfig,
  customHandlebarBaseId?: string | null
): BikeAssetCacheStatus {
  const cockpitLoaded: Partial<Record<CockpitModelId, boolean>> = {};
  for (const id of resolveRequiredCockpitModelIds(config, customHandlebarBaseId)) {
    cockpitLoaded[id] = Boolean(getCachedCockpitModel(id));
  }
  const activeDevBike = getActiveDevBikeForConfig(config);
  const customMeshEntries = resolveRequiredDevMeshPartsForConfig(config);
  const customMeshItems: BikeAssetCheckItem[] = [];
  for (const entry of customMeshEntries) {
    const cached = Boolean(getCachedDevImportedPart(entry.part.id));
    const err = getDevImportedPartLoadError(entry.part.id);
    // Skip empty metadata entries that carry neither inline payload nor URL
    if (!cached && !err && !isDevImportedPartAttemptable(entry.part)) {
      continue;
    }
    customMeshItems.push({
      id: `dev-mesh:${entry.part.id}`,
      label: entry.label,
      kind: entry.kind,
      loaded: cached,
      failed: Boolean(!cached && err),
      error: !cached && err ? err : undefined,
    });
  }
  const charVariant = normalizeCharacterVariantId(config.rider?.characterVariant);
  return {
    tsunamiGlbLoaded: Boolean(getCachedTsunamiSnm100Glb()),
    nandorGlbLoaded: Boolean(getCachedNandorFrameGlb()),
    jayjoGlbLoaded: Boolean(getCachedJayJoGlb(charVariant)),
    mtbForkLoaded: config.mtbFork.startsWith('custom:')
      ? {}
      : {
          [config.mtbFork]: Boolean(getCachedMtbForkGlb(config.mtbFork)),
        },
    cockpitLoaded,
    customMeshItems,
    customFrameName: config.devBikeId ? activeDevBike?.name ?? null : null,
  };
}

export function getLiveBikeAssetLoadingSnapshot(
  config: BikeConfig,
  customHandlebarBaseId?: string | null
): BikeAssetLoadingSnapshot {
  const snapshot = evaluateBikeAssetLoading(
    config,
    getLiveBikeCacheStatus(config, customHandlebarBaseId),
    customHandlebarBaseId
  );
  const charProgress = getJayJoGlbLoadProgress(snapshot.characterVariantId);
  if (!snapshot.ready && snapshot.characterLoadingOnly) {
    return {
      ...snapshot,
      progress01: Math.max(0.04, charProgress.progress01),
      characterProgress01: charProgress.progress01,
      characterStatus: charProgress.status,
      pendingLabel: charProgress.status,
    };
  }
  return {
    ...snapshot,
    characterProgress01: charProgress.progress01,
    characterStatus: charProgress.status,
  };
}

export async function ensureBikeAssetsLoaded(
  config: BikeConfig,
  customHandlebarBaseId?: string | null
): Promise<void> {
  const loaders: Array<() => Promise<unknown>> = [];

  if (config.category === 'mtb') {
    if (!config.devBikeId && config.mtbFrameset === 'elves-nandor' && !getCachedNandorFrameGlb()) {
      loaders.push(() => loadNandorFrameGlb());
    }
    if (!config.mtbFork.startsWith('custom:') && !getCachedMtbForkGlb(config.mtbFork)) {
      loaders.push(() => loadMtbForkGlb(config.mtbFork));
    }
  } else if (!config.devBikeId && config.frameset === 'tsunami-snm100' && !getCachedTsunamiSnm100Glb()) {
    loaders.push(() => loadTsunamiSnm100Glb());
  }

  for (const id of resolveRequiredCockpitModelIds(config, customHandlebarBaseId)) {
    if (!getCachedCockpitModel(id)) {
      loaders.push(() => loadCockpitModel(id));
    }
  }

  const charVariant = normalizeCharacterVariantId(config.rider?.characterVariant);
  if (!getCachedJayJoGlb(charVariant)) {
    loaders.push(() => loadJayJoGlb(charVariant));
  }

  for (const entry of resolveRequiredDevMeshPartsForConfig(config)) {
    if (!getCachedDevImportedPart(entry.part.id) && isDevImportedPartAttemptable(entry.part)) {
      const partSpec = entry.part;
      loaders.push(() => preloadDevImportedPart(partSpec));
    }
  }

  if (loaders.length === 0) return;
  for (let i = 0; i < loaders.length; i++) {
    await loaders[i]();
    if (i < loaders.length - 1 && typeof window !== 'undefined') {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
    }
  }
}

export function subscribeBikeAssetLoading(
  config: BikeConfig,
  customHandlebarBaseId: string | null | undefined,
  onUpdate: () => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (config.category === 'mtb') {
    if (!config.devBikeId && config.mtbFrameset === 'elves-nandor' && !getCachedNandorFrameGlb()) {
      cleanups.push(onNandorFrameGlbReady(onUpdate));
    }
    if (!config.mtbFork.startsWith('custom:') && !getCachedMtbForkGlb(config.mtbFork)) {
      cleanups.push(onMtbForkGlbReady(config.mtbFork, onUpdate));
    }
  } else if (!config.devBikeId && config.frameset === 'tsunami-snm100' && !getCachedTsunamiSnm100Glb()) {
    cleanups.push(onTsunamiGlbReady(onUpdate, false));
  }

  for (const id of resolveRequiredCockpitModelIds(config, customHandlebarBaseId)) {
    if (!getCachedCockpitModel(id)) {
      cleanups.push(onCockpitModelReady(id, onUpdate, false));
    }
  }

  const charVariant = normalizeCharacterVariantId(config.rider?.characterVariant);
  if (!getCachedJayJoGlb(charVariant)) {
    cleanups.push(onJayJoGlbReady(onUpdate, false, charVariant));
    cleanups.push(onJayJoGlbProgress(onUpdate, charVariant));
  }

  const needsDevCustomWait = resolveRequiredDevMeshPartsForConfig(config).some(
    (entry) => !getCachedDevImportedPart(entry.part.id) && isDevImportedPartAttemptable(entry.part)
  );

  if (needsDevCustomWait) {
    cleanups.push(onDevCustomModelReady(onUpdate));
  }

  return () => {
    for (const cancel of cleanups) {
      cancel();
    }
  };
}
